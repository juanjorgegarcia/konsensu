"""Generate konsensu overview PPTX from structured slide data.

Run via the venv:
    /tmp/konsensu-deck-venv/Scripts/python.exe generate-deck.py

Outputs: 2026-05-01-konsensu-overview.pptx in same directory.
"""

from pathlib import Path
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN

OUTPUT = Path(__file__).parent / "2026-05-01-konsensu-overview.pptx"

ACCENT = RGBColor(0x2C, 0x3E, 0x50)  # dark blue-gray
ACCENT_HIGHLIGHT = RGBColor(0xC0, 0x39, 0x2B)  # red for the +444%
MUTED = RGBColor(0x7F, 0x8C, 0x8D)


def add_title_slide(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])  # blank
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = RGBColor(0xF8, 0xF9, 0xFA)

    # Title
    tb = slide.shapes.add_textbox(Inches(0.8), Inches(2.2), Inches(11.6), Inches(1.5))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.LEFT
    r = p.add_run()
    r.text = "konsensu"
    r.font.size = Pt(72)
    r.font.bold = True
    r.font.color.rgb = ACCENT

    # Subtitle
    tb = slide.shapes.add_textbox(Inches(0.8), Inches(3.7), Inches(11.6), Inches(1.0))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.LEFT
    r = p.add_run()
    r.text = "AI helps you ship code. konsensu helps you trust it."
    r.font.size = Pt(28)
    r.font.italic = True
    r.font.color.rgb = ACCENT

    # Author + date
    tb = slide.shapes.add_textbox(Inches(0.8), Inches(6.2), Inches(11.6), Inches(0.6))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.LEFT
    r = p.add_run()
    r.text = "Juan Jorge Garcia · 2026-05-01"
    r.font.size = Pt(16)
    r.font.color.rgb = MUTED


def add_content_slide(prs, title, blocks):
    """Generic content slide. blocks is a list of dicts:
    {'kind': 'p'|'bullet'|'quote'|'highlight'|'italic', 'text': str, 'level': int, 'bold': bool}
    """
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    # Title bar
    tb = slide.shapes.add_textbox(Inches(0.8), Inches(0.4), Inches(11.6), Inches(0.9))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    r = p.add_run()
    r.text = title
    r.font.size = Pt(36)
    r.font.bold = True
    r.font.color.rgb = ACCENT

    # Body
    tb = slide.shapes.add_textbox(Inches(0.8), Inches(1.6), Inches(11.6), Inches(5.5))
    tf = tb.text_frame
    tf.word_wrap = True

    for i, block in enumerate(blocks):
        if i == 0:
            p = tf.paragraphs[0]
        else:
            p = tf.add_paragraph()

        kind = block.get("kind", "p")
        text = block.get("text", "")
        level = block.get("level", 0)
        bold = block.get("bold", False)
        color = block.get("color")

        if kind == "bullet":
            p.level = level
            r = p.add_run()
            r.text = "• " + text
            r.font.size = Pt(20)
            if bold:
                r.font.bold = True
            if color:
                r.font.color.rgb = color
            p.space_after = Pt(8)
        elif kind == "quote":
            r = p.add_run()
            r.text = "“" + text + "”"
            r.font.size = Pt(22)
            r.font.italic = True
            r.font.color.rgb = ACCENT
            p.space_before = Pt(12)
            p.space_after = Pt(12)
        elif kind == "highlight":
            r = p.add_run()
            r.text = text
            r.font.size = Pt(28)
            r.font.bold = True
            r.font.color.rgb = ACCENT_HIGHLIGHT
            p.space_before = Pt(8)
            p.space_after = Pt(8)
        elif kind == "italic":
            r = p.add_run()
            r.text = text
            r.font.size = Pt(18)
            r.font.italic = True
            r.font.color.rgb = MUTED
            p.space_before = Pt(8)
        else:  # 'p'
            r = p.add_run()
            r.text = text
            r.font.size = Pt(22)
            if bold:
                r.font.bold = True
            if color:
                r.font.color.rgb = color
            p.space_after = Pt(10)


def add_table_slide(prs, title, header_rows, body_rows):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    # Title
    tb = slide.shapes.add_textbox(Inches(0.8), Inches(0.4), Inches(11.6), Inches(0.9))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    r = p.add_run()
    r.text = title
    r.font.size = Pt(36)
    r.font.bold = True
    r.font.color.rgb = ACCENT

    rows = 1 + len(body_rows)
    cols = len(header_rows)
    table = slide.shapes.add_table(rows, cols, Inches(0.8), Inches(1.6), Inches(11.6), Inches(4.5)).table

    for ci, h in enumerate(header_rows):
        cell = table.cell(0, ci)
        cell.text = h
        for p in cell.text_frame.paragraphs:
            for r in p.runs:
                r.font.size = Pt(18)
                r.font.bold = True
                r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
        cell.fill.solid()
        cell.fill.fore_color.rgb = ACCENT

    for ri, row in enumerate(body_rows):
        for ci, val in enumerate(row):
            cell = table.cell(ri + 1, ci)
            cell.text = val
            for p in cell.text_frame.paragraphs:
                for r in p.runs:
                    r.font.size = Pt(16)


def main():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    # Slide 1 — Title
    add_title_slide(prs)

    # Slide 2 — The problem
    add_content_slide(prs, "The problem", [
        {"kind": "p", "text": "AI agents write code now — fast, confident, sometimes wrong.", "bold": True},
        {"kind": "p", "text": "Humans can't cheaply tell good code from \"looks good but broken.\""},
        {"kind": "p", "text": "Reviewing every AI PR carefully = the new bottleneck."},
        {"kind": "quote", "text": "Adoption stalls when verification cost > automation savings."},
        {"kind": "italic", "text": "Like a junior dev's PR — needs the same review effort, even if the code arrived faster."},
    ])

    # Slide 3 — The insight
    add_content_slide(prs, "The insight", [
        {"kind": "p", "text": "Different AI models, trained differently, catch different bugs.", "bold": True},
        {"kind": "p", "text": "Like a second opinion from 5 different doctors, not just 1."},
        {"kind": "p", "text": "Tested on real merged PRs:"},
        {"kind": "bullet", "text": "Claude alone found 16 critical bugs", "level": 0},
        {"kind": "bullet", "text": "Claude + OpenAI + Google + Chinese open-source models found 87", "level": 0},
        {"kind": "highlight", "text": "+444% more bugs caught — at zero extra cost"},
        {"kind": "italic", "text": "Cross-cultural diversity matters: Western + Eastern AIs see structurally different things."},
    ])

    # Slide 4 — What konsensu does
    add_content_slide(prs, "What konsensu does", [
        {"kind": "bullet", "text": "Reads your pull request"},
        {"kind": "bullet", "text": "Asks many different AI models to review it in parallel"},
        {"kind": "bullet", "text": "Aggregates their findings; flags disagreements as signal"},
        {"kind": "bullet", "text": "A final \"judge\" model checks the result"},
        {"kind": "bullet", "text": "Confident → marks ready for human merge"},
        {"kind": "bullet", "text": "Unclear → posts what was found, asks for human review"},
        {"kind": "italic", "text": "Never auto-merges in v0 — you keep the merge button."},
    ])

    # Slide 5 — Free-first economics
    add_content_slide(prs, "Why now: free-first economics", [
        {"kind": "p", "text": "Subscriptions you already pay for bundle generous quotas:", "bold": True},
        {"kind": "bullet", "text": "Claude Pro · ChatGPT Plus · Gemini Advanced · GitHub Copilot Pro"},
        {"kind": "p", "text": "Local AI runs on your laptop:"},
        {"kind": "bullet", "text": "Qwen, DeepSeek, Mistral via Ollama"},
        {"kind": "p", "text": "Free-tier APIs cover the rest:"},
        {"kind": "bullet", "text": "OpenRouter free models (Tencent, Alibaba, NVIDIA, Meta open-weights)"},
        {"kind": "highlight", "text": "16 AI voices at near-zero extra cost per PR"},
        {"kind": "italic", "text": "Paid AI is opt-in for high-stakes — not the default."},
    ])

    # Slide 6 — Where konsensu sits today
    add_content_slide(prs, "Where konsensu sits today", [
        {"kind": "bullet", "text": "Pre-alpha, private repository"},
        {"kind": "bullet", "text": "Specification just written: full pipeline + schemas + error handling + testing plan"},
        {"kind": "bullet", "text": "Designed to validate its own assumptions:"},
        {"kind": "bullet", "text": "Every numeric value carries an explicit calibration plan", "level": 1},
        {"kind": "bullet", "text": "Empirical baseline shipped: 10 real bugs from open-source Python projects", "level": 1},
        {"kind": "bullet", "text": "Honest about the open questions"},
    ])

    # Slide 7 — What's next (table)
    add_table_slide(prs, "What's next",
        ["Stage", "What ships"],
        [
            ["v0 (now)", "Pipeline runs end-to-end on real PRs"],
            ["v0.5", "Expanded validation: 50 more real bugs (Python + JS)"],
            ["v1", "Formal calibration: 50-PR labeled corpus, 2 human reviewers"],
            ["v2", "Research paper / preprint — publishable cross-vendor finding"],
        ])
    # Add caption below table
    last = prs.slides[-1]
    tb = last.shapes.add_textbox(Inches(0.8), Inches(6.3), Inches(11.6), Inches(0.6))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    r = p.add_run()
    r.text = "External expert review committed before v1 public release."
    r.font.size = Pt(16)
    r.font.italic = True
    r.font.color.rgb = MUTED

    # Slide 8 — Ask
    add_content_slide(prs, "Ask", [
        {"kind": "p", "text": "Read the spec — feedback on assumptions you spot as weak", "bold": True},
        {"kind": "p", "text": "Connect us to people who'd be good external reviewers", "bold": True},
        {"kind": "italic", "text": "Academic ML + software-engineering folks; OSS code-review tool authors"},
        {"kind": "p", "text": "Share your AI-PR-review pain points — what should v0 catch that we missed?", "bold": True},
        {"kind": "p", "text": ""},
        {"kind": "p", "text": "📂 github.com/juanjorgegarcia/konsensu  (private — ask for access)"},
    ])

    # Slide 9 — Thanks
    add_content_slide(prs, "Thanks", [
        {"kind": "p", "text": "konsensu — cross-vendor LLM consensus for autonomous code agent trust", "bold": True},
        {"kind": "p", "text": ""},
        {"kind": "italic", "text": "Composed of existing tools. Honest about what's hypothesis. Calibrated by design."},
    ])

    prs.save(OUTPUT)
    print(f"Saved: {OUTPUT}")


if __name__ == "__main__":
    main()
