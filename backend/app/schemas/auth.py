from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


class UserOut(ORMModel):
    id: int
    full_name: str
    phone: str | None
    username: str
    role: str
    brigade_id: int | None
    is_active: bool
    created_at: datetime


class LoginResponse(TokenPair):
    user: UserOut