from sqlalchemy import String, Boolean
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import Base, TimestampMixin


class SystemFlag(Base, TimestampMixin):
    __tablename__ = "system_flags"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[bool] = mapped_column(Boolean, default=False)
    description: Mapped[str | None] = mapped_column(String(255))


class ProviderPermission(Base, TimestampMixin):
    """Records written permission for public display of market data."""
    __tablename__ = "provider_permissions"

    provider: Mapped[str] = mapped_column(String(64), primary_key=True)
    permission_reference: Mapped[str] = mapped_column(String(255))
    allows_public_display: Mapped[bool] = mapped_column(Boolean, default=False)
    allows_derived_analytics: Mapped[bool] = mapped_column(Boolean, default=False)
    allows_redistribution: Mapped[bool] = mapped_column(Boolean, default=False)
    valid_until: Mapped[str | None] = mapped_column(String(32))