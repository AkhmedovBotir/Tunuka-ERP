from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.permissions import Role, role_can_access
from app.core.security import TokenError, decode_token, parse_bearer_token, verify_token_type
from app.models.user import User

DbSession = Annotated[AsyncSession, Depends(get_db)]


async def get_current_user(
    db: DbSession,
    authorization: Annotated[str | None, Header()] = None,
) -> User:
    try:
        token = parse_bearer_token(authorization)
        payload = decode_token(token)
        if not verify_token_type(payload, "access"):
            raise TokenError("Invalid access token")
        user_id = int(payload["sub"])
    except (TokenError, KeyError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Avtorizatsiya ma'lumotlari noto'g'ri, qayta kiring",
        ) from None

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Foydalanuvchi topilmadi yoki hisobi faol emas",
        )
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: Role):
    required = set(roles)

    async def _checker(user: CurrentUser) -> User:
        role = Role(user.role)
        if role == Role.ADMIN:
            return user
        if role not in required:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bu bo'lim yoki amal uchun ruxsatingiz yetarli emas",
            )
        return user

    return _checker


def require_any_role(roles: set[Role]):
    async def _checker(user: CurrentUser) -> User:
        if role_can_access(Role(user.role), roles):
            return user
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bu bo'lim yoki amal uchun ruxsatingiz yetarli emas",
        )

    return _checker