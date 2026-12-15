"""The e-mail as the sender wrote it, as a document of its own for the panel's iframe.

It is served (not built in the page with srcdoc) so it carries its own CSP: a
srcdoc frame inherits the panel's `default-src 'self'`, which blocks the
e-mail's images and styles. Here scripts, forms and plugins stay off (CSP
sandbox, no allow-scripts), only images, styles and fonts load, links open in
a new tab, and only the panel itself may frame it.
"""
import html as htmlmod
import re

from fastapi.responses import HTMLResponse

FRAME_CSP = (
    "default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline' https:; "
    "font-src https: data:; form-action 'none'; frame-ancestors 'self'; "
    # allow-same-origin only so the panel can measure the height; scripts stay off
    "sandbox allow-same-origin allow-popups allow-popups-to-escape-sandbox"
)

# E-mails are made for a white page: keep it, and fit wide layouts to the pane.
FRAME_CSS = """
html, body { margin: 0; padding: 0; background: #fff; }
html { overflow-y: hidden; }
body { padding: 16px; color: #202124; font: 14px/1.5 -apple-system, system-ui, 'Segoe UI', Roboto, sans-serif;
  overflow-wrap: anywhere; word-break: break-word; display: flow-root; } /* holds floats and margins: its box is the height */
img { max-width: 100%; height: auto; }
table { max-width: 100% !important; }
td, th { word-break: break-word; }
pre { white-space: pre-wrap; font: inherit; margin: 0; }
a { color: #1a73e8; }
"""

_URL_RE = re.compile(r"https?://[^\s<>\"']+[^\s<>\"'.,;:!?)\]]")


def linkify(text: str) -> str:
    """Plain text as HTML: everything escaped, URLs turned into links."""
    out: list[str] = []
    last = 0
    for m in _URL_RE.finditer(text):
        out.append(htmlmod.escape(text[last:m.start()]))
        url = htmlmod.escape(m.group(0))
        out.append(f'<a href="{url}">{url}</a>')
        last = m.end()
    out.append(htmlmod.escape(text[last:]))
    return "".join(out)


def frame_document(*, html: str | None = None, text: str | None = None) -> str:
    body = html if html is not None else f"<pre>{linkify(text or 'Sem texto neste e-mail.')}</pre>"
    return (
        '<!doctype html><html><head><meta charset="utf-8">'
        '<meta name="referrer" content="no-referrer"><base target="_blank">'
        f"<style>{FRAME_CSS}</style></head><body>{body}</body></html>"
    )


def frame_response(document: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(document, status_code=status, headers={
        "Content-Security-Policy": FRAME_CSP,
        "X-Frame-Options": "SAMEORIGIN",
    })
