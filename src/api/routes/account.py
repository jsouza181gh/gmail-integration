"""/api/account: how to call the user, and leaving (disconnect Gmail, or delete everything)."""
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select

from src.accounts.exit import (
    BACKUP_COPIES_KEPT,
    AccountProtected,
    account_email,
    delete_account,
    disconnect,
)
from src.accounts.name import clean_name
from src.api.deps import ApiDeps, get_deps, request_ip, require_user
from src.api.display_name import gmail_name, login_name
from src.api.session_cookies import clear_session
from src.db.models import GmailAccount, User
from src.db.scope import current_account, system_scope
from src.gmail.clients import GmailClients
from src.llm.types import Schema

router = APIRouter(prefix="/api/account", tags=["account"])


class AccountInfo(Schema):
    email: str
    status: str
    can_delete: bool  # the admin account cannot be deleted through the panel
    backup_copies: int  # database dumps kept by the deploy
    name: str | None  # how the panel calls the user


class NameIn(Schema):
    name: str


class DeleteIn(Schema):
    email: str
    password: str | None = None
    code: str | None = None


def _clients(deps: ApiDeps) -> GmailClients:
    if deps.clients is None:
        raise HTTPException(503, "Gmail indisponível nesta instância da API")
    return deps.clients


def _info(deps: ApiDeps, user_id: int) -> AccountInfo:
    with system_scope(), deps.sf() as s:
        user = s.get(User, user_id)
        account = s.scalars(select(GmailAccount).where(GmailAccount.user_id == user_id)).first()
        if user is None or account is None:
            raise HTTPException(404, "conta não encontrada")
        return AccountInfo(
            email=account.email_address,
            status=account.status,
            can_delete=user.role != "admin",
            backup_copies=BACKUP_COPIES_KEPT,
            name=user.display_name,
        )


@router.get("")
def info(request: Request, user_id: int = Depends(require_user)) -> AccountInfo:
    deps = get_deps(request)
    found = _info(deps, user_id)
    if found.name is not None:
        return found
    with deps.sf() as s:
        username = s.get_one(User, user_id).username
    return found.model_copy(update={"name": gmail_name(deps, user_id) or login_name(username)})


@router.put("/name", status_code=204)
def set_name(body: NameIn, request: Request, user_id: int = Depends(require_user)) -> None:
    try:
        name = clean_name(body.name)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    with get_deps(request).sf.begin() as s:
        s.get_one(User, user_id).display_name = name


@router.post("/disconnect", status_code=204)
def disconnect_gmail(request: Request, user_id: int = Depends(require_user)) -> None:
    deps = get_deps(request)
    disconnect(deps.sf, _clients(deps), current_account())
    deps.log.record("account_disconnected", request_ip(request), f"conta {current_account()}")


@router.post("/delete", status_code=204)
def delete(
    body: DeleteIn, request: Request, response: Response, user_id: int = Depends(require_user)
) -> None:
    deps = get_deps(request)
    clients = _clients(deps)
    current = _info(deps, user_id)
    if not current.can_delete:
        raise HTTPException(403, "a conta do administrador não pode ser excluída pelo painel")
    if body.email.strip().lower() != (account_email(deps.sf, user_id) or "").lower():
        raise HTTPException(422, "o e-mail digitado não confere com o da conta")
    ip = request_ip(request)
    if not deps.auth.confirm_identity(user_id, body.password[:256] if body.password else None,
                                      body.code[:64] if body.code else None, ip):
        if deps.auth.check_open(ip) != "ok":
            raise HTTPException(423, "login bloqueado")
        # not 401: the panel client would refresh and retry, doubling the failure count
        raise HTTPException(403, "senha ou código inválido")
    try:
        delete_account(deps.sf, clients, user_id)
    except AccountProtected as exc:
        raise HTTPException(403, str(exc)) from exc
    deps.log.record("account_deleted", ip, f"usuário {user_id}")
    clear_session(response)
