from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
OUT = DOCS / "SOA-Sunum.pptx"

NAVY = RGBColor(0x1F, 0x2D, 0x3D)
BLUE = RGBColor(0x40, 0x9E, 0xFF)
GREEN = RGBColor(0x67, 0xC2, 0x3A)
GRAY = RGBColor(0x6B, 0x77, 0x85)
LIGHT = RGBColor(0xF5, 0xF7, 0xFA)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
BORDER = RGBColor(0xE4, 0xE7, 0xED)
LIGHT_BLUE = RGBColor(0xEC, 0xF5, 0xFF)
LIGHT_GREEN = RGBColor(0xF0, 0xF9, 0xEB)
SOFT_GRAY = RGBColor(0xF7, 0xF8, 0xFA)
LIGHT_TEXT = RGBColor(0xD9, 0xE2, 0xF0)


def set_run(run, size, bold=False, color=NAVY, font="Calibri"):
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.name = font
    run.font.color.rgb = color


def add_text(slide, text, left, top, width, height, size=18, bold=False,
             color=NAVY, align=PP_ALIGN.LEFT, font="Calibri",
             line_spacing=1.0, anchor=MSO_ANCHOR.TOP):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = box.text_frame
    tf.word_wrap = True
    tf.auto_size = MSO_AUTO_SIZE.NONE
    tf.vertical_anchor = anchor
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0

    for index, line in enumerate(text.split("\n")):
        paragraph = tf.paragraphs[0] if index == 0 else tf.add_paragraph()
        paragraph.alignment = align
        paragraph.line_spacing = line_spacing
        run = paragraph.add_run()
        run.text = line
        set_run(run, size, bold, color, font)
    return box


def add_bullets(slide, items, left, top, width, height, size=15,
                color=NAVY, space_after=7, bullet="•"):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = box.text_frame
    tf.word_wrap = True
    tf.auto_size = MSO_AUTO_SIZE.NONE
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0

    for index, item in enumerate(items):
        paragraph = tf.paragraphs[0] if index == 0 else tf.add_paragraph()
        paragraph.space_after = Pt(space_after)
        paragraph.line_spacing = 1.05
        run = paragraph.add_run()
        run.text = f"{bullet}  {item}"
        set_run(run, size, False, color)
    return box


def add_box(slide, left, top, width, height, fill, line, title,
            subtitle=None, title_size=14, subtitle_size=10.5,
            title_color=NAVY, subtitle_color=GRAY,
            align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.MIDDLE):
    shape = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(left), Inches(top), Inches(width), Inches(height)
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    shape.line.color.rgb = line
    shape.line.width = Pt(0.75)
    shape.shadow.inherit = False

    tf = shape.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = Inches(0.12)
    tf.margin_right = Inches(0.12)
    tf.margin_top = Inches(0.06)
    tf.margin_bottom = Inches(0.06)

    paragraph = tf.paragraphs[0]
    paragraph.alignment = align
    run = paragraph.add_run()
    run.text = title
    set_run(run, title_size, True, title_color)

    if subtitle:
        paragraph2 = tf.add_paragraph()
        paragraph2.alignment = align
        paragraph2.space_before = Pt(2)
        run2 = paragraph2.add_run()
        run2.text = subtitle
        set_run(run2, subtitle_size, False, subtitle_color)
    return shape


def add_table(slide, data, left, top, width, col_widths,
              row_height=0.42, font_size=11.5):
    rows, cols = len(data), len(data[0])
    shape = slide.shapes.add_table(
        rows, cols, Inches(left), Inches(top), Inches(width),
        Inches(row_height * rows)
    )
    table = shape.table

    for index, col_width in enumerate(col_widths):
        table.columns[index].width = Inches(col_width)

    for row_index, row in enumerate(data):
        table.rows[row_index].height = Inches(row_height)
        for col_index, value in enumerate(row):
            cell = table.cell(row_index, col_index)
            cell.margin_left = Inches(0.08)
            cell.margin_right = Inches(0.08)
            cell.margin_top = Inches(0.03)
            cell.margin_bottom = Inches(0.03)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()

            if row_index == 0:
                cell.fill.fore_color.rgb = NAVY
                color = WHITE
                bold = True
            else:
                cell.fill.fore_color.rgb = LIGHT if row_index % 2 == 0 else WHITE
                color = NAVY
                bold = False

            text_frame = cell.text_frame
            text_frame.word_wrap = True
            paragraph = text_frame.paragraphs[0]
            paragraph.alignment = PP_ALIGN.LEFT
            run = paragraph.add_run()
            run.text = str(value)
            set_run(run, font_size, bold, color)
    return table


def add_image_fit(slide, path, left, top, max_width, max_height):
    with Image.open(path) as image:
        width_px, height_px = image.size

    aspect = width_px / height_px
    width = max_width
    height = width / aspect
    if height > max_height:
        height = max_height
        width = height * aspect

    x = left + (max_width - width) / 2
    y = top + (max_height - height) / 2
    slide.shapes.add_picture(str(path), Inches(x), Inches(y), Inches(width), Inches(height))


def add_code(slide, code, left, top, width, height, size=11.5):
    shape = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(left), Inches(top), Inches(width), Inches(height)
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = SOFT_GRAY
    shape.line.color.rgb = BORDER
    shape.line.width = Pt(0.75)
    shape.shadow.inherit = False

    tf = shape.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.TOP
    tf.margin_left = Inches(0.14)
    tf.margin_right = Inches(0.14)
    tf.margin_top = Inches(0.12)
    tf.margin_bottom = Inches(0.12)

    for index, line in enumerate(code.split("\n")):
        paragraph = tf.paragraphs[0] if index == 0 else tf.add_paragraph()
        paragraph.space_after = Pt(0)
        paragraph.line_spacing = 1.05
        run = paragraph.add_run()
        run.text = line
        set_run(run, size, False, NAVY, "Consolas")


def add_footer(slide, page):
    add_text(slide, "YZM 3219 · Servis Odaklı Mimari · 2026", 0.6, 7.12, 8.0, 0.25,
             size=9, color=GRAY)
    add_text(slide, str(page), 12.15, 7.12, 0.55, 0.25, size=9, color=GRAY,
             align=PP_ALIGN.RIGHT)


def content_slide(prs, title, subtitle=None, page=None):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_text(slide, title, 0.6, 0.42, 12.1, 0.65, size=28, bold=True)
    if subtitle:
        add_text(slide, subtitle, 0.6, 1.02, 12.1, 0.35, size=13, color=GRAY)
    line = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0.6), Inches(1.45), Inches(1.2), Inches(0.05)
    )
    line.fill.solid()
    line.fill.fore_color.rgb = BLUE
    line.line.fill.background()
    if page is not None:
        add_footer(slide, page)
    return slide


def add_notes(slide, notes):
    slide.notes_slide.notes_text_frame.text = notes


def main():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    prs.core_properties.title = "Akıllı İstihdam Platformu — SOA Proje Sunumu"
    prs.core_properties.author = "YZM 3219 Ekibi"
    prs.core_properties.subject = "6 Katmanlı SOA · SOAP · gRPC · Node.js/Vue.js · Jooble REST"

    # 1 — Title
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    background = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height
    )
    background.fill.solid()
    background.fill.fore_color.rgb = NAVY
    background.line.fill.background()

    accent = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(1.35), Inches(0.12), Inches(2.2)
    )
    accent.fill.solid()
    accent.fill.fore_color.rgb = BLUE
    accent.line.fill.background()

    add_text(slide, "Akıllı Şehir Yetenek &\nOtonom İstihdam Platformu",
             1.15, 1.35, 11.2, 1.9, size=40, bold=True, color=WHITE)
    add_text(slide, "YZM 3219 · Servis Odaklı Mimari · Proje Sunumu",
             1.15, 3.45, 11.2, 0.5, size=18, color=LIGHT_TEXT)
    add_text(slide, "6 Katmanlı SOA · SOAP · gRPC · Node.js/Vue.js · Jooble REST",
             1.15, 4.25, 11.2, 0.4, size=14, color=BLUE)
    add_text(slide, "İsmail Şamil Kocakavuk · Engin Kılıç · Mehmet Emir Ersoy · Ahmet Can Yıldız · Emre Durmuş  |  Aralık 2026",
             1.15, 6.55, 11.2, 0.35, size=11, color=LIGHT_TEXT)
    add_notes(slide, "Proje: Akıllı Şehir Yetenek & Otonom İstihdam Platformu. 5 resmi SOA isteri ve 6 katmanlı mimari.")

    # 2 — Problem
    slide = content_slide(prs, "Problem", "Neden bu platform?", 2)
    cards = [
        ("Kötü ifade edilen yetenekler",
         "Adaylar yetkinliklerini CV'de doğru biçimde yansıtamıyor; pozisyona göre eksiklerini göremiyor."),
        ("Manuel ön eleme yükü",
         "İşveren yüzlerce başvuru arasında kayboluyor; doğru adaya haftalar sonra ulaşıyor."),
        ("Doğrulama eksikliği",
         "CV'de yazan teknik bilgi ilk mülakata kadar test edilemiyor; iki tarafın da zamanı boşa gidiyor."),
    ]
    for index, (title, body) in enumerate(cards):
        left = 0.6 + index * 4.12
        add_box(slide, left, 1.85, 3.9, 3.65, LIGHT, BORDER, title,
                body, title_size=16, subtitle_size=12, anchor=MSO_ANCHOR.TOP)
    add_text(slide, "Hedef: canlı ilan + CV eşleştirme + doğrulanmış yetenek",
             0.6, 6.15, 12.1, 0.4, size=17, bold=True, color=BLUE)
    add_notes(slide, "Üç problem: ifade, ön eleme, doğrulama. Çözüm: canlı ilan, eşleştirme, test.")

    # 3 — Originality
    slide = content_slide(prs, "Özgün Değer", "Ürünü farklı kılan dört şey", 3)
    value_cards = [
        ("Canlı ilan havuzu", "Jooble REST ile Türkiye ilanları; canlı test: 53 sonuç / 20 import."),
        ("CV ↔ ilan eşleştirme", "CV ve ilan gereksinimlerini yetkinlik ve deneyim bazlı skorla eşleştirme."),
        ("Doğrulanmış yetenek", "İlan + CV kesişimine özel AI destekli teknik test ve gRPC ile puanlama."),
        ("Çok protokollü SOA", "REST + SOAP + gRPC aynı üründe; servis kompozisyonu Node katmanında."),
    ]
    positions = [(0.6, 1.85), (6.82, 1.85), (0.6, 4.12), (6.82, 4.12)]
    for (left, top), (title, body) in zip(positions, value_cards):
        add_box(slide, left, top, 5.9, 2.0, LIGHT_BLUE if top < 4 else LIGHT_GREEN,
                BORDER, title, body, title_size=16, subtitle_size=12, anchor=MSO_ANCHOR.TOP)
    add_text(slide, "Servis kompozisyonu: Node, Jooble + CV + SOAP/gRPC servislerini birleştirir.",
             0.6, 6.45, 12.1, 0.35, size=13, color=GRAY)
    add_notes(slide, "Özgün değer: canlı ilan, eşleştirme, doğrulama ve çok protokollü mimari.")

    # 4 — Requirements mapping
    slide = content_slide(prs, "Resmi İsterler → Çözüm", "Slaytlardaki 5 proje isteri", 4)
    data = [
        ["Resmi ister", "Projede karşılığı", "Durum"],
        ["6 katmanlı SOA tasarımı", "docs/soa-ders-uyumu.md + 6 katmanlı mimari", "Tamam"],
        ["SOAP iletişim", "CvService WSDL: GetCvSummary, ValidateCv", "Tamam"],
        ["gRPC iletişim", "CvAnalysisService.AnalyzeCv & TechnicalTestService.EvaluateTest", "Tamam"],
        ["Node.js/Vue.js API", "Node/Express REST (17 modül) + Vue 3 SPA", "Tamam"],
        ["En az 1 hazır API", "6 dış API (Jooble, Lever, Gemini, Google Meet, Nature RSS, Brevo)", "Tamam"],
    ]
    add_table(slide, data, 0.6, 1.8, 12.1, [3.4, 7.3, 1.4], row_height=0.55, font_size=12)
    add_text(slide, "Proje ağırlığı %20 · 5/5 ister karşılanıyor", 0.6, 5.35, 12.1, 0.4,
             size=17, bold=True, color=GREEN)
    add_text(slide, "Kaynak: YZM 3219 proje isterleri (SOA1.pdf s.8).",
             0.6, 5.9, 12.1, 0.35, size=11, color=GRAY)
    add_notes(slide, "5 resmi isterin tamamı karşılanıyor. Proje notun %20'si.")

    # 5 — 6 layers
    slide = content_slide(prs, "6 Katmanlı SOA Mimarisi", "Papazoglou katmanları — slayt terminolojisiyle", 5)
    layers = [
        ("1 · Business Domain", "İstihdam ekosistemi · aday · işveren · şehir · yetkinlik", LIGHT_BLUE),
        ("2 · Business Process", "CV · ilan · eşleştirme · başvuru · test · mülakat", LIGHT_GREEN),
        ("3 · Business Service", "17 modül: CV · Job · Matching · Tests · Meet · Messages · Research · AI", LIGHT_BLUE),
        ("4 · Infrastructure Services", "JWT/RBAC · SOAP · gRPC · SSE · AES-256-GCM · Gemini · SMTP", LIGHT_GREEN),
        ("5 · Component Realization", "Node/Express · Vue 3 · MySQL repos · PDF/DOCX parser · AI tools", LIGHT_BLUE),
        ("6 · Operational Systems", "MySQL 8.4 (40 tablo) · Jooble · Lever · Gemini · Google Meet · Nature RSS", LIGHT_GREEN),
    ]
    for index, (title, subtitle, fill) in enumerate(layers):
        top = 1.82 + index * 0.84
        add_box(slide, 0.6, top, 8.55, 0.72, fill, BORDER, title, subtitle,
                title_size=13.5, subtitle_size=10, anchor=MSO_ANCHOR.MIDDLE)
    add_box(slide, 9.45, 1.82, 3.25, 2.1, LIGHT, BORDER,
            "Papazoglou 6 katman",
            "Her katman projede somut bir bileşene bağlandı. Katman 4 alt kırılımları ayrı slaytta.",
            title_size=14, subtitle_size=11, anchor=MSO_ANCHOR.TOP)
    add_box(slide, 9.45, 4.15, 3.25, 1.7, LIGHT_GREEN, BORDER,
            "Odak",
            "REST + SOAP + gRPC birlikte; servis sözleşmeleri WSDL ve proto.",
            title_size=14, subtitle_size=11, anchor=MSO_ANCHOR.TOP)
    add_notes(slide, "Slayttaki 6 katman: domain, process, service, infrastructure, realization, operational.")

    # 6 — Layers 1-2
    slide = content_slide(prs, "Katman 1–2: Domain ve Süreç", "İstihdam ekosistemi ve uçtan uca akış", 6)
    add_text(slide, "Domain", 0.6, 1.8, 4.0, 0.35, size=16, bold=True)
    domain_items = ["Aday", "İşveren", "Şehir", "Yetkinlik"]
    for index, item in enumerate(domain_items):
        top = 2.25 + index * 0.72
        add_box(slide, 0.6, top, 3.9, 0.55, LIGHT, BORDER, item, None,
                title_size=12, subtitle_size=10, anchor=MSO_ANCHOR.MIDDLE)

    add_text(slide, "Süreç akışı", 4.95, 1.8, 7.8, 0.35, size=16, bold=True)
    flow = [
        ("CV intake", "Tamam", GREEN),
        ("Jooble ingest", "Canlı", GREEN),
        ("Eşleştirme", "Tamam", GREEN),
        ("Başvuru", "Tamam", GREEN),
        ("Test/Mülakat", "Tamam", GREEN),
    ]
    box_width = 1.42
    gap = 0.13
    start_left = 4.95
    for index, (title, status, color) in enumerate(flow):
        left = start_left + index * (box_width + gap)
        add_box(slide, left, 2.45, box_width, 1.15, LIGHT_BLUE, BORDER, title, None,
                title_size=11, subtitle_size=9, anchor=MSO_ANCHOR.MIDDLE)
        add_text(slide, status, left, 3.72, box_width, 0.3, size=10, color=color,
                 align=PP_ALIGN.CENTER)
        if index < len(flow) - 1:
            add_text(slide, "→", left + box_width + 0.01, 2.85, 0.12, 0.3,
                     size=14, color=GRAY, align=PP_ALIGN.CENTER)

    add_text(slide, "CV, ilan, eşleştirme, başvuru, teknik test ve Google Meet mülakat akışı uçtan uca çalışıyor.",
             4.95, 4.45, 7.8, 0.35, size=12, color=GRAY)
    add_text(slide, "Jooble ilanları normalize edilip upsert edilir; tekrar import duplicate yaratmaz.",
             4.95, 4.85, 7.8, 0.5, size=12, color=NAVY)
    add_notes(slide, "Domain: aday, işveren, şehir, yetkinlik. Süreç: CV, Jooble, eşleştirme, başvuru, test, mülakat.")

    # 7 — Layer 3 service inventory
    slide = content_slide(prs, "Katman 3: Servis Envanteri", "REST + SOAP + gRPC birlikte", 7)
    service_data = [
        ["Servis", "Protokol", "Kontrat / endpoint", "Durum"],
        ["CV Service", "REST", "/api/cvs", "Tamam"],
        ["CvService", "SOAP 1.1", ":8081/cv?wsdl · GetCvSummary, ValidateCv", "Tamam"],
        ["CvAnalysisService", "gRPC", ":50051 · AnalyzeCv", "Tamam"],
        ["TechnicalTestService", "gRPC", ":50051 · EvaluateTest", "Tamam"],
        ["Job / Matching / App", "REST", "/api/jobs · /api/applications", "Tamam"],
        ["Dış İlan (Jooble/Lever)", "REST (dış)", "tr.jooble.org · api.lever.co", "Canlı"],
        ["Meet / Messages / AI", "REST + SSE", "/api/meet · /conversations · /ai", "Tamam"],
        ["Academic Research", "REST + RSS", "/api/research · Nature Careers RSS", "Tamam"],
    ]
    add_table(slide, service_data, 0.6, 1.78, 12.1, [3.2, 1.6, 5.5, 1.8],
              row_height=0.40, font_size=11)
    add_text(slide, "Servis sözleşmeleri: WSDL (cv-service.wsdl) ve proto3 (cv.proto).",
             0.6, 6.15, 12.1, 0.35, size=12, color=GRAY)
    add_notes(slide, "Servis envanteri: CV, SOAP, gRPC, Job, Jooble, matching, application; test/chat/meet planlı.")

    # 8 — Layer 4 infrastructure
    slide = content_slide(prs, "Katman 4: Altyapı Servisleri", "Slayttaki alt kırılımlarla", 8)
    quadrants = [
        ("Technical Utility", ["JWT doğrulama", "zod validation", "Hata yönetimi", "morgan log"]),
        ("Access Services", ["Jooble adapter", "SOAP client", "gRPC client"]),
        ("Management & Monitoring", ["/health", "/health/db", "Jooble status"]),
        ("Interaction Services", ["Vue 3 SPA", "Aday ekranları", "İşveren ekranları"]),
    ]
    positions = [(0.6, 1.82), (6.82, 1.82), (0.6, 4.15), (6.82, 4.15)]
    for (left, top), (title, items) in zip(positions, quadrants):
        add_box(slide, left, top, 5.9, 2.0, LIGHT, BORDER, title, None,
                title_size=15, subtitle_size=10, anchor=MSO_ANCHOR.TOP)
        add_bullets(slide, items, left + 0.18, top + 0.55, 5.55, 1.2,
                    size=11, color=GRAY, space_after=2)
    add_text(slide, "Slayttaki alt kırılımlar: technical utility, access, management/monitoring, interaction.",
             0.6, 6.45, 12.1, 0.35, size=12, color=GRAY)
    add_notes(slide, "Katman 4: JWT, SOAP/gRPC, Jooble adapter, health ve Vue interaction.")

    # 9 — Layers 5-6
    slide = content_slide(prs, "Katman 5–6: Gerçekleştirim ve Operasyonel", "Kod ve çalışma ortamı", 9)
    add_text(slide, "Component Realization", 0.6, 1.8, 5.8, 0.35, size=16, bold=True)
    add_bullets(slide, [
        "Node/Express modülleri (17 modül)",
        "SOAP ve gRPC server/client",
        "Vue 3 ekranları (Pinia + Element Plus)",
        "45 SQL migration + MySQL repos",
        "PDF/DOCX parser + Gemini AI tools",
    ], 0.6, 2.25, 5.8, 3.3, size=13, space_after=8)

    add_text(slide, "Operational Systems", 6.9, 1.8, 5.8, 0.35, size=16, bold=True)
    add_bullets(slide, [
        "MySQL 8.4 `employment_oltp` (40 tablo)",
        "Jooble REST & Lever API",
        "Google OAuth + Calendar/Meet API",
        "Google Gemini API + Nature RSS",
        "Brevo SMTP + dosya deposu (`uploads/`)",
    ], 6.9, 2.25, 5.8, 3.3, size=13, space_after=8)
    add_text(slide, "Veri MySQL'de kalıcı; memory fallback var.",
             0.6, 6.2, 12.1, 0.35, size=12, color=GRAY)
    add_notes(slide, "Katman 5: Node/Vue/SQL/LLM. Katman 6: MySQL, Jooble, Meet, dosya deposu.")

    # 10 — SOAP
    slide = content_slide(prs, "SOAP: WSDL ve Gerçek Çağrı", "Document/literal · CvService", 10)
    add_bullets(slide, [
        "WSDL: server/src/soap/cv-service.wsdl",
        "Yerel: http://127.0.0.1:8081/cv?wsdl",
        "REST WSDL: GET /api/soap/wsdl",
        "Operasyonlar: GetCvSummary, ValidateCv",
        "REST köprüleri: /api/cvs/:id/soap-summary ve soap-validation",
    ], 0.6, 1.8, 5.5, 3.8, size=13, space_after=8)
    add_code(slide, """<soapenv:Envelope xmlns:soapenv="..."
    xmlns:cv="http://employment.local/cv">
  <soapenv:Body>
    <cv:GetCvSummaryRequest>
      <cv:cvId>{uuid}</cv:cvId>
    </cv:GetCvSummaryRequest>
  </soapenv:Body>
</soapenv:Envelope>

// REST -> SOAP -> MySQL
GET /api/cvs/:id/soap-summary
GET /api/cvs/:id/soap-validation""", 6.25, 1.8, 6.3, 4.1)
    add_text(slide, "SOAP 1.1 XML sözleşmesi; Node client WSDL'i okuyarak çağrı yapar.", 6.25, 6.1, 6.3, 0.3,
             size=11, color=GRAY, align=PP_ALIGN.CENTER)
    add_notes(slide, "SOAP doküman/literal; WSDL sözleşmesi. UI'da SOAP özet butonu gerçek çağrı yapar.")

    # 11 — gRPC
    slide = content_slide(prs, "gRPC: Proto ve Canlı İş Akışı", "Binary RPC · proto3", 11)
    add_bullets(slide, [
        "Proto: server/src/grpc/cv.proto",
        "Servis 1: CvAnalysisService/AnalyzeCv",
        "Servis 2: TechnicalTestService/EvaluateTest",
        "Endpoint: 127.0.0.1:50051",
        "Teknik test değerlendirmesi doğrudan gRPC üzerinden çalışır.",
    ], 0.6, 1.8, 5.5, 3.8, size=13, space_after=8)
    add_code(slide, """service CvAnalysisService {
  rpc AnalyzeCv (AnalyzeCvRequest)
      returns (CvAnalysis);
}

service TechnicalTestService {
  rpc EvaluateTest (EvaluateTestRequest)
      returns (EvaluateTestResponse);
}""", 6.25, 1.8, 6.3, 3.35)
    add_box(slide, 6.25, 5.35, 6.3, 0.75, LIGHT_GREEN, BORDER,
            "Aynı analiz, üç protokol", "REST · SOAP · gRPC",
            title_size=12, subtitle_size=10)
    add_text(slide, "UI'da gRPC analiz butonu; proto sözleşmesi.",
             6.25, 6.35, 6.3, 0.3, size=11, color=GRAY, align=PP_ALIGN.CENTER)
    add_notes(slide, "gRPC binary protokol; proto sözleşmesi ve AnalyzeCv çağrısı.")

    # 12 — Node/Vue API
    slide = content_slide(prs, "Node.js / Vue.js API", "REST + JWT + Vue 3 SPA", 12)
    add_bullets(slide, [
        "/api/auth · kayıt, giriş, e-posta OTP, Google OAuth",
        "/api/cvs · CRUD + PDF + SOAP/gRPC köprüleri",
        "/api/jobs · /api/companies · /api/locations",
        "/api/applications · teknik test + mülakat akışı",
        "/api/research · akademik fırsatlar ve başvurular",
        "17 backend modülü · 40 MySQL tablosu",
    ], 0.6, 1.8, 5.6, 4.0, size=13, space_after=8)
    add_box(slide, 6.45, 1.8, 6.25, 4.2, LIGHT_BLUE, BORDER,
            "Vue 3 Ön Yüz Mimarisi",
            "• Pinia state yönetimi (çoklu hesap desteği)\n• Vue Router (aday / işveren / akademik / admin rolleri)\n• Element Plus bileşen kütüphanesi\n• SSE (/api/events/stream) ile gerçek zamanlı bildirim ve mesajlaşma\n• AI Asistan paneli (onaylı ai_plans akışı)",
            title_size=16, subtitle_size=12, anchor=MSO_ANCHOR.TOP)
    add_text(slide, "JWT + RBAC (requireRole) + Zod şema doğrulama.", 0.6, 6.45, 12.1, 0.35,
             size=12, color=GRAY)
    add_notes(slide, "Node/Express REST ve Vue 3 ekranları; JWT ile rol kontrolü.")

    # 13 — External APIs
    slide = content_slide(prs, "Hazır / Dış API Entegrasyonları (6 Adet)", "Üretim ve geliştirme ortamında aktif", 13)
    ext_data = [
        ["Dış Servis", "Protokol / Tip", "Kullanım Amacı"],
        ["Jooble API", "REST", "Canlı Türkiye iş ilanları arama ve içe aktarma"],
        ["Lever API", "REST", "Dış şirket ilanlarını senkronize etme"],
        ["Google Gemini API", "REST (JSON)", "CV/ilan ayrıştırma, AI asistan ve soru üretimi"],
        ["Google OAuth & Meet", "OAuth2 + REST", "Google ile giriş ve mülakat toplantısı oluşturma"],
        ["Nature Careers RSS", "XML / RSS", "Akademik araştırma ilanlarını içe aktarma"],
        ["Brevo SMTP", "SMTP", "E-posta doğrulama ve şifre sıfırlama kodları"],
    ]
    add_table(slide, ext_data, 0.6, 1.85, 12.1, [3.0, 2.2, 6.9], row_height=0.52, font_size=11.5)
    add_text(slide, "Tüm API anahtarları .env içindedir; repoda tutulmaz.", 0.6, 6.15, 12.1, 0.35,
             size=12, color=GRAY)
    add_notes(slide, "6 dış API entegrasyonu: Jooble, Lever, Gemini, Google Meet, Nature RSS, Brevo SMTP.")

    # 14 — Demo flow
    slide = content_slide(prs, "Demo Akışı", "7 adımda uçtan uca", 14)
    demo_steps = [
        ("1", "Aday girişi"),
        ("2", "CV oluştur / PDF yükle"),
        ("3", "İlanlar / Jooble'dan çek"),
        ("4", "Eşleşme + SOAP/gRPC"),
        ("5", "Başvuru (aday)"),
        ("6", "İşveren: başvuranlar"),
        ("7", "Kapanış: 5 ister + 6 katman"),
    ]
    for index, (number, label) in enumerate(demo_steps):
        column = index // 4
        row = index % 4
        left = 0.6 + column * 6.2
        top = 1.9 + row * 1.15
        circle = slide.shapes.add_shape(
            MSO_SHAPE.OVAL, Inches(left), Inches(top), Inches(0.5), Inches(0.5)
        )
        circle.fill.solid()
        circle.fill.fore_color.rgb = BLUE
        circle.line.fill.background()
        add_text(slide, number, left, top + 0.08, 0.5, 0.3, size=14, bold=True,
                 color=WHITE, align=PP_ALIGN.CENTER)
        add_text(slide, label, left + 0.7, top + 0.05, 5.2, 0.4, size=14, color=NAVY)
    add_text(slide, "Canlı demo veya ekran kaydı; yedek görseller docs/ altında.",
             0.6, 6.45, 12.1, 0.35, size=12, color=GRAY)
    add_notes(slide, "Demo: aday CV, SOAP/gRPC, ilanlar, Jooble, işveren ilanı.")

    # 15 — Status
    slide = content_slide(prs, "Durum ve Yol Haritası", "Bugün neredeyiz?", 15)
    add_box(slide, 0.6, 1.8, 5.9, 4.5, LIGHT_GREEN, BORDER, "Tamamlanan", None,
            title_size=16, subtitle_size=10, anchor=MSO_ANCHOR.TOP)
    add_bullets(slide, [
        "CV REST + PDF/DOCX metin çıkarımı",
        "SOAP (GetCvSummary, ValidateCv) + /api/soap/wsdl",
        "gRPC (AnalyzeCv + EvaluateTest)",
        "Job REST + Jooble & Lever canlı",
        "Eşleştirme + başvuru + teknik test",
        "Google Meet + mesajlaşma + SSE bildirim",
        "Gemini AI asistan + Nature RSS araştırma",
        "MySQL 8.4 (40 tablo, 45 migration)",
        "6 katman dokümanı (docs/soa-ders-uyumu.md)",
    ], 0.8, 2.35, 5.5, 3.8, size=11.5, space_after=3)

    add_box(slide, 6.82, 1.8, 5.9, 4.5, LIGHT, BORDER, "İleriye Dönük Genişletme", None,
            title_size=16, subtitle_size=10, anchor=MSO_ANCHOR.TOP)
    add_bullets(slide, [
        "OpenAPI / Swagger UI dokümantasyonu",
        "gRPC/SOAP servislerinin ayrı mikroservislere ayrılması",
        "Otomatik ölçekleme ve merkezi log toplama",
    ], 7.02, 2.35, 5.5, 3.6, size=12, space_after=6)
    add_text(slide, "SOA isterleri 5/5; ürün derinleşiyor.", 0.6, 6.45, 12.1, 0.35,
             size=13, color=GREEN, bold=True)
    add_notes(slide, "Tamamlanan ve planlanan işler. SOA isterleri 5/5.")

    # 16 — Closing
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    background = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height
    )
    background.fill.solid()
    background.fill.fore_color.rgb = NAVY
    background.line.fill.background()

    add_text(slide, "Teşekkürler", 0.8, 1.5, 11.8, 0.8, size=40, bold=True,
             color=WHITE, align=PP_ALIGN.CENTER)
    add_text(slide, "Sorular & Katkılar", 0.8, 2.35, 11.8, 0.5, size=22,
             color=LIGHT_TEXT, align=PP_ALIGN.CENTER)
    line = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(5.9), Inches(3.05), Inches(1.5), Inches(0.06)
    )
    line.fill.solid()
    line.fill.fore_color.rgb = BLUE
    line.line.fill.background()
    add_text(slide, "GitHub: https://github.com/samil07kocakavuk/JoBridge",
             0.8, 3.45, 11.8, 0.4, size=13, color=WHITE, align=PP_ALIGN.CENTER)
    add_text(slide, "Referanslar: Papazoglou, SOA 2nd ed. (2012) · YZM 3219 slaytları · Jooble REST API",
             0.8, 6.25, 11.8, 0.6, size=10, color=LIGHT_TEXT, align=PP_ALIGN.CENTER)
    add_notes(slide, "Repo ve Trello linklerini sunumda görünür yap. Sorular.")

    prs.save(str(OUT))
    print(f"Saved {OUT}")


if __name__ == "__main__":
    main()
