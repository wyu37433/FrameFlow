"""FrameFlow local performance nodes for ComfyUI. Only accepts typed graph inputs."""
from pathlib import Path
import uuid
import math
import wave
import numpy as np
import torch
import folder_paths
from .rehearsal import encode

SR = 24000
CATEGORY = "FrameFlow/角色表演"
TEXT = ("STRING", {"default": "", "multiline": True})


class Dialogue:
    CATEGORY = CATEGORY
    FUNCTION = "make"
    RETURN_TYPES = ("FF_DIALOGUE", "STRING")
    RETURN_NAMES = ("台词", "文本")

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"actor": ("STRING", {"default": "旁白"}), "text": TEXT,
                             "identity": ("STRING", {"default": ""})}}

    def make(self, actor, text, identity):
        return ({"actor": actor, "id": identity or actor, "text": text}, text)


class Direction:
    CATEGORY = CATEGORY
    FUNCTION = "make"

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"preset": (cls.presets,), "detail": TEXT,
                             "strength": ("INT", {"default": 65, "min": 0, "max": 100})}}

    def make(self, preset, detail, strength):
        return ((preset, detail, strength),)


class Movement(Direction):
    RETURN_TYPES = ("FF_ACTION",)
    presets = ["静立", "点头", "摇头", "挥手", "指向前方", "摊手", "后退", "向前一步", "低头"]


class Expression(Direction):
    RETURN_TYPES = ("FF_FACE",)
    presets = ["平静", "微笑", "大笑", "惊讶", "难过", "生气", "紧张", "怀疑"]


class Voice:
    CATEGORY = CATEGORY
    FUNCTION = "make"
    RETURN_TYPES = ("AUDIO",)

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"line": ("FF_DIALOGUE",),
                             "gain": ("INT", {"default": 100, "min": 0, "max": 150}),
                             "voice_name": ("STRING", {"default": "无声"})},
                "optional": {"recording": ("AUDIO",)}}

    def make(self, line, gain, voice_name, recording=None):
        if recording is None:
            data = torch.zeros(1, 1, int(SR * max(1.2, min(8, len(line["text"])*.24))))
        else:
            data = recording["waveform"][:1].detach().float().cpu().mean(1, keepdim=True)
            length = int(data.shape[-1] * SR / recording["sample_rate"])
            if not 0 < length <= 120 * SR:
                raise ValueError("单条录音时长需在 120 秒以内")
            data = torch.nn.functional.interpolate(data, size=length, mode="linear", align_corners=False)
            data = torch.clamp(data * (gain / 100), -1, 1)
        return ({"waveform": data, "sample_rate": SR},)


class Take:
    CATEGORY = CATEGORY
    FUNCTION = "make"
    RETURN_TYPES = ("FF_TAKES", "STRING")
    RETURN_NAMES = ("表演序列", "表演指令")

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"line": ("FF_DIALOGUE",),
                             "pause_ms": ("INT", {"default": 350, "min": 0, "max": 4000})},
                "optional": {"previous": ("FF_TAKES",), "voice": ("AUDIO",),
                             "action": ("FF_ACTION",), "expression": ("FF_FACE",)}}

    def make(self, line, pause_ms, previous=(), voice=None, action=None, expression=None):
        if voice is None:
            voice = Voice().make(line, 0, "无声")[0]
        if voice["sample_rate"] != SR:
            voice = Voice().make(line, 100, "音频", voice)[0]
        sound = voice["waveform"][0].mean(0).detach().cpu().numpy()
        action = action or ("静立", "", 0)
        expression = expression or ("平静", "", 0)
        script = "，".join(filter(None, [line["actor"], action[0], action[1], expression[0],
                                       expression[1], "「"+line["text"]+"」" if line["text"] else ""]))
        cue = dict(line, action=action, expression=expression, script=script, sound=sound,
                   rest=round(pause_ms * SR / 1000))
        items = (*previous, cue)
        return (items, "\n".join(c["script"] for c in items))


class Stage:
    CATEGORY = CATEGORY
    FUNCTION = "render"
    RETURN_TYPES = ("AUDIO", "STRING")
    RETURN_NAMES = ("完整对白", "表演指令")
    OUTPUT_NODE = True

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"takes": ("FF_TAKES",), "title": ("STRING", {"default": "排练"}),
                             "run_id": ("STRING", {"default": ""})}}

    def render(self, takes, title, run_id):
        if sum(len(t["sound"])+t["rest"] for t in takes) > 120 * SR:
            raise ValueError("对白合计超过 120 秒，请分镜运行")
        pcm = np.concatenate([x for t in takes for x in (t["sound"], np.zeros(t["rest"],np.float32))])
        seconds = len(pcm) / SR
        root = Path(folder_paths.get_output_directory()) / "FrameFlow"
        root.mkdir(exist_ok=True)
        name = uuid.uuid4().hex
        wav = root / (name+".wav")
        movie = root / (name+".mp4")
        with wave.open(str(wav), "wb") as f:
            f.setparams((1, 2, SR, 0, "NONE", "NONE"))
            f.writeframes((np.clip(pcm,-1,1)*32767).astype("<i2").tobytes())
        encode(movie, wav, takes, title, SR)
        files = [{"filename": p.name, "subfolder": "FrameFlow", "type": "output"} for p in (movie,wav)]
        script = "\n".join(t["script"] for t in takes)
        return {"ui":{"frameflow":files, "duration":[seconds]},
                "result": ({"waveform":torch.from_numpy(pcm)[None,None,:], "sample_rate":SR},script)}


NODE_CLASS_MAPPINGS = {"FFDialogue":Dialogue, "FFVoice":Voice, "FFMovement":Movement,
                       "FFExpression":Expression, "FFTake":Take, "FFStage":Stage}
NODE_DISPLAY_NAME_MAPPINGS = dict(zip(NODE_CLASS_MAPPINGS,
    ["角色与台词","角色配音","人物动作","神态表情","合并表演","排练输出"]))
