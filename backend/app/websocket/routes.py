from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from app.websocket.manager import manager
from app.scanner.scoring_engine import run_scanner
import asyncio
import json

router = APIRouter()

# Background task to broadcast data every 3 seconds
async def broadcast_scanner_data():
    while True:
        if manager.active_connections:
            data = run_scanner()
            await manager.broadcast({"type": "scanner_update", "data": data})
        await asyncio.sleep(3)

@router.websocket("/ws/scanner")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        # Send initial data immediately upon connection
        initial_data = run_scanner()
        await websocket.send_json({"type": "scanner_update", "data": initial_data})
        
        while True:
            # Keep connection open
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
