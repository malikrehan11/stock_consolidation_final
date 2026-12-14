from sqlalchemy import String, Boolean, Integer
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import Base, TimestampMixin, new_uuid


class AdvertisementSlot(Base, TimestampMixin):
    __tablename__ = "advertisement_slots"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(80), nullable=False)         # e.g. "dashboard_top"
    placement: Mapped[str] = mapped_column(String(80), nullable=False)    # dashboard | landing
    adsense_slot_id: Mapped[str | None] = mapped_column(String(64))
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    min_plan_tier_shown: Mapped[str] = mapped_column(String(16), default="free")  # ads only for free
    weight: Mapped[int] = mapped_column(Integer, default=1)