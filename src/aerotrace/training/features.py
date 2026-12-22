"""DINOv2 in PyTorch: feature extraction for experiments, and the ONNX export wrapper."""

from collections.abc import Sequence

import numpy as np
import timm
import torch
from torch import Tensor, nn

from aerotrace.training.splits import Item
from aerotrace.vision.preprocess import load_rgb, to_model_input
from aerotrace.vision.types import PATCH, FloatArray

# Apache-2.0 weights from Meta, distributed through timm on the Hugging Face Hub.
BACKBONE = "vit_small_patch14_dinov2.lvd142m"
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"


class PatchFeatures(nn.Module):
    """Patches averaged over the chosen layers, last-layer patches, and the whole-image vector."""

    def __init__(self, size: int, layers: Sequence[int]) -> None:
        super().__init__()
        self.net = timm.create_model(BACKBONE, pretrained=True, img_size=size, num_classes=0)
        self.layers = list(layers)

    def forward(self, image: Tensor) -> tuple[Tensor, Tensor, Tensor]:
        outputs = self.net.get_intermediate_layers(
            image, n=self.layers, return_prefix_tokens=True, norm=True
        )
        patches = torch.stack([o[0] for o in outputs]).mean(0)
        return patches, outputs[-1][0], outputs[-1][1][:, 0]


def smooth(patches: Tensor, grid: int) -> Tensor:
    """3 x 3 neighbourhood average with replicated edges, then unit length."""
    n, _, d = patches.shape
    image = patches.transpose(1, 2).reshape(n, d, grid, grid)
    padded = nn.functional.pad(image, (1, 1, 1, 1), mode="replicate")
    pooled = nn.functional.avg_pool2d(padded, 3, stride=1)
    return nn.functional.normalize(pooled.flatten(2).transpose(1, 2), dim=-1)


def load_batch(items: Sequence[Item], size: int) -> FloatArray:
    return np.stack([to_model_input(load_rgb(i.file), size) for i in items])


@torch.inference_mode()
def extract(
    model: PatchFeatures, items: Sequence[Item], size: int, batch: int = 4, turns: int = 0
) -> tuple[Tensor, Tensor]:
    """Prepared patch and image vectors, kept in half precision. `turns` rotates by 90 degrees."""
    model = model.to(DEVICE).eval()
    all_patches, all_cls = [], []
    for start in range(0, len(items), batch):
        images = torch.from_numpy(load_batch(items[start : start + batch], size)).to(DEVICE)
        images = torch.rot90(images, turns, (2, 3))
        with torch.autocast(DEVICE, enabled=DEVICE == "cuda"):
            patches, _, cls = model(images)
        all_patches.append(smooth(patches.float(), size // PATCH).half().cpu())
        all_cls.append(nn.functional.normalize(cls.float(), dim=-1).cpu())
    return torch.cat(all_patches), torch.cat(all_cls)
