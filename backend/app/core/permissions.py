from enum import Enum


class Role(str, Enum):
    ADMIN = "admin"
    WAREHOUSE = "warehouse"
    BRIGADIER = "brigadier"


ROLE_PERMISSIONS: dict[Role, set[str]] = {
    Role.ADMIN: {
        "dashboard",
        "warehouse",
        "orders",
        "brigades",
        "finance",
        "settings",
        "sync",
        "view_cost_price",
        "view_profit",
        "view_finance_splits",
        "view_all_debts",
        "view_all_brigades",
    },
    Role.WAREHOUSE: {
        "dashboard",
        "warehouse",
        "orders_fulfillment",
        "sync",
        "view_cost_price",
    },
    Role.BRIGADIER: {
        "dashboard",
        "orders_own",
        "brigades_own",
        "sync",
    },
}

ROLE_HIERARCHY: dict[Role, set[Role]] = {
    Role.ADMIN: {Role.ADMIN, Role.WAREHOUSE, Role.BRIGADIER},
    Role.WAREHOUSE: {Role.WAREHOUSE},
    Role.BRIGADIER: {Role.BRIGADIER},
}

FINANCE_ROLES = {Role.ADMIN}
SETTINGS_ADMIN_ONLY = {Role.ADMIN}
WAREHOUSE_WRITE = {Role.ADMIN, Role.WAREHOUSE}
ORDERS_READ_ALL = {Role.ADMIN, Role.WAREHOUSE}
BRIGADE_KPI_FULL = {Role.ADMIN}


def has_permission(role: Role | str, permission: str) -> bool:
    try:
        role_enum = Role(role)
    except ValueError:
        return False
    return permission in ROLE_PERMISSIONS.get(role_enum, set())


def role_can_access(user_role: Role, required: Role | set[Role]) -> bool:
    if user_role == Role.ADMIN:
        return True
    allowed = ROLE_HIERARCHY.get(user_role, set())
    if isinstance(required, Role):
        return required in allowed
    return bool(allowed.intersection(required))