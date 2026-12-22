"""Greedy k-centre coreset: keep a small set of patches that still covers all the variety.

Start with one patch. Repeatedly add the patch that is farthest from everything kept so far.
Distances are computed in a random low-dimensional projection, which is much faster and
approximately preserves distances (the Johnson-Lindenstrauss lemma).
"""

import torch
from torch import Tensor


@torch.inference_mode()
def greedy_coreset(
    patches: Tensor, keep: int, device: str, projection_dims: int = 128, seed: int = 0
) -> Tensor:
    """Return the row indices to keep."""
    total, dims = patches.shape
    if keep >= total:
        return torch.arange(total)
    generator = torch.Generator().manual_seed(seed)
    projection = torch.randn(dims, projection_dims, generator=generator) / projection_dims**0.5
    small = torch.cat([part.float() @ projection for part in patches.split(100_000)]).to(device)
    squared_norms = (small**2).sum(1)

    current = int(torch.randint(total, (1,), generator=generator))
    nearest = torch.full((total,), torch.inf, device=device)
    chosen = []
    for _ in range(keep):
        chosen.append(current)
        distance = squared_norms + squared_norms[current] - 2 * (small @ small[current])
        nearest = torch.minimum(nearest, distance)
        current = int(nearest.argmax())
    return torch.tensor(chosen)
