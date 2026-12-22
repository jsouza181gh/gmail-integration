"""How the user wants to be called."""
import unicodedata

NAME_MAX = 40


def clean_name(raw: str) -> str | None:
    """Single spaces, no control or invisible characters; empty means "use the Gmail name"."""
    words = "".join(c if c.isspace() or unicodedata.category(c)[0] != "C" else "" for c in raw).split()
    name = " ".join(words)
    if len(name) > NAME_MAX:
        raise ValueError(f"Use até {NAME_MAX} letras.")
    return name or None
