from fastapi import APIRouter
from app.api.v1.health import router as health_router

api_router = APIRouter()
api_router.include_router(health_router)

# Future stage routers get added here:
# api_router.include_router(auth_router)
# api_router.include_router(scanner_router)
# ...