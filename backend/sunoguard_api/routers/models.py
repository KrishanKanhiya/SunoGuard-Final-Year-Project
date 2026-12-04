"""Released model inspection routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from sunoguard_api.deps import get_registry, require_auth
from sunoguard_api.models_registry import ModelRegistry
from sunoguard_api.schemas import ModelInfoResponse

router = APIRouter(prefix="/v1", tags=["models"], dependencies=[Depends(require_auth)])


@router.get("/models", response_model=list[ModelInfoResponse])
async def list_loaded_models(
    registry: ModelRegistry = Depends(get_registry),
) -> list[ModelInfoResponse]:
    """List preloaded released model bundles and scope metadata."""
    return [ModelInfoResponse(**row) for row in registry.to_metadata_dicts()]
