"""The name to suggest when the user has not chosen one."""
from sqlalchemy import select

from src.accounts.name import NAME_MAX, clean_name
from src.api.deps import ApiDeps
from src.api.greeting import first_name, primary_display_name
from src.db.models import GmailAccount, User
from src.db.scope import system_scope


def gmail_name(deps: ApiDeps, user_id: int) -> str | None:
    """First name on the user's Gmail (else a login name that reads like one).

    Also runs during the onboarding, before there is a session: the account
    comes from the user, not from the current scope."""
    with system_scope(), deps.sf() as s:
        username = s.get_one(User, user_id).username
        account = s.scalars(select(GmailAccount.id).where(GmailAccount.user_id == user_id)).first()

    def fetch() -> str | None:
        if deps.clients is None or account is None:
            return None
        service = deps.clients.service_for(account)
        return primary_display_name(service.users().settings().sendAs().list(userId="me").execute())

    display = deps.greeter.name(account, fetch) if account is not None else None
    name = first_name(display, username)
    return clean_name(name[:NAME_MAX]) if name else None
