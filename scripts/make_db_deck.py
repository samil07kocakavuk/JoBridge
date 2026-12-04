from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
OUT = DOCS / "DB-Sunum.pptx"

PAPER = RGBColor(0xF2, 0xEE, 0xE5)
CARD = RGBColor(0xFB, 0xF8, 0xF1)
INK = RGBColor(0x18, 0x15, 0x12)
INK_2 = RGBColor(0x42, 0x3D, 0x34)
MUTED = RGBColor(0x76, 0x6E, 0x60)
LINE = RGBColor(0xD7, 0xCE, 0xBD)
ACCENT = RGBColor(0xCF, 0x4A, 0x32)
OLIVE = RGBColor(0x56, 0x66, 0x41)
AMBER = RGBColor(0x9A, 0x6A, 0x20)
WHITE = RGBColor(0xFF, 0xFD, 0xF7)
DARK_2 = RGBColor(0x24, 0x21, 0x1D)
PAPER_DIM = RGBColor(0xBC, 0xB3, 0xA4)

SERIF = "Georgia"
SANS = "Segoe UI"
MONO = "Consolas"


def add_rect(slide, left, top, width, height, fill, line=None, line_width=0.75):
    shape = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height)
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    if line is None:
        shape.line.fill.background()
    else:
        shape.line.color.rgb = line
        shape.line.width = Pt(line_width)
    shape.shadow.inherit = False
    return shape


def add_text(slide, text, left, top, width, height, size=14, color=INK,
             font=SANS, bold=False, italic=False, align=PP_ALIGN.LEFT,
             line_spacing=1.05, anchor=MSO_ANCHOR.TOP, space_after=0):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    tf.vertical_anchor = anchor

    for index, line in enumerate(str(text).split("\n")):
        paragraph = tf.paragraphs[0] if index == 0 else tf.add_paragraph()
        paragraph.alignment = align
        paragraph.line_spacing = line_spacing
        if space_after:
            paragraph.space_after = Pt(space_after)
        run = paragraph.add_run()
        run.text = line
        run.font.size = Pt(size)
        run.font.name = font
        run.font.bold = bold
        run.font.italic = italic
        run.font.color.rgb = color
    return box


def add_rule(slide, left, top, width, color=LINE, height=0.012):
    add_rect(slide, left, top, width, height, color)


def footer(slide, page):
    add_text(slide, "İSTİHDAM MASASI · YZM 3101 · VERİTABANI", 0.65, 7.16, 8.5, 0.18,
             size=7.5, color=MUTED, font=MONO)
    add_text(slide, f"2026 · {page:02d}", 11.6, 7.16, 1.1, 0.18,
             size=7.5, color=MUTED, font=MONO, align=PP_ALIGN.RIGHT)


def new_slide(prs, kicker, title, page, dark=False):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_rect(slide, 0, 0, 13.333, 7.5, INK if dark else PAPER)
    if not dark:
        add_text(slide, kicker.upper(), 0.65, 0.34, 9.0, 0.22,
                 size=7.5, color=ACCENT, font=MONO)
        add_text(slide, title, 0.65, 0.58, 11.8, 0.7,
                 size=29, color=INK, font=SERIF)
        add_rule(slide, 0.65, 1.42, 12.02, LINE)
        footer(slide, page)
    return slide


def add_card(slide, left, top, width, height, fill=CARD, line=LINE, pad=0.18):
    add_rect(slide, left, top, width, height, fill, line)
    return left + pad, top + pad, width - pad * 2, height - pad * 2


def add_table(slide, data, left, top, width, col_widths, row_height=0.4,
              font_size=9.5, header_size=8):
    rows, cols = len(data), len(data[0])
    shape = slide.shapes.add_table(
        rows, cols, Inches(left), Inches(top), Inches(width), Inches(row_height * rows)
    )
    table = shape.table
    for index, col_width in enumerate(col_widths):
        table.columns[index].width = Inches(col_width)
    for row_index, row in enumerate(data):
        table.rows[row_index].height = Inches(row_height)
        for col_index, value in enumerate(row):
            cell = table.cell(row_index, col_index)
            cell.margin_left = Inches(0.07)
            cell.margin_right = Inches(0.07)
            cell.margin_top = Inches(0.03)
            cell.margin_bottom = Inches(0.03)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            if row_index == 0:
                cell.fill.fore_color.rgb = INK
                color, bold, font = PAPER, True, MONO
            else:
                cell.fill.fore_color.rgb = CARD if row_index % 2 else PAPER
                color, bold, font = INK_2, False, SANS
            tf = cell.text_frame
            tf.word_wrap = True
            paragraph = tf.paragraphs[0]
            run = paragraph.add_run()
            run.text = str(value)
            run.font.size = Pt(header_size if row_index == 0 else font_size)
            run.font.name = font
            run.font.bold = bold
            run.font.color.rgb = color
    return shape


def add_code(slide, code, left, top, width, height, size=8):
    add_rect(slide, left, top, width, height, INK)
    add_text(slide, code, left + 0.14, top + 0.12, width - 0.28, height - 0.24,
             size=size, color=PAPER, font=MONO, line_spacing=1.15)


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


def add_stat(slide, left, top, width, label, value, note):
    add_text(slide, label.upper(), left, top, width, 0.18, size=7, color=MUTED, font=MONO)
    add_text(slide, value, left, top + 0.22, width, 0.55, size=30, color=INK, font=SERIF)
    add_text(slide, note, left, top + 0.82, width, 0.3, size=9, color=MUTED, font=SANS)


def add_entity(slide, name, fields, left, top, width=2.65, height=1.18):
    add_rect(slide, left, top, width, height, CARD, LINE)
    add_rect(slide, left, top, 0.045, height, ACCENT)
    add_text(slide, name, left + 0.16, top + 0.08, width - 0.25, 0.24,
             size=11.5, color=INK, font=SERIF, bold=True)
    add_text(slide, fields, left + 0.16, top + 0.36, width - 0.25, height - 0.4,
             size=7.2, color=INK_2, font=MONO, line_spacing=1.12)


def add_connector(slide, x1, y1, x2, y2, color=RGBColor(0x9E, 0x94, 0x80)):
    conn = slide.shapes.add_connector(
        MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2)
    )
    conn.line.color.rgb = color
    conn.line.width = Pt(1.15)


def build():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    # ---------- 01 cover ----------
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_rect(slide, 0, 0, 13.333, 7.5, INK)
    add_rect(slide, 0.65, 0.75, 0.055, 5.4, ACCENT)
    add_text(slide, "YZM 3101 · VERİTABANI YÖNETİM SİSTEMLERİ", 0.95, 0.85, 10, 0.25,
             size=8, color=PAPER_DIM, font=MONO)
    add_text(slide, "Veri, akışın\narkasında.", 0.95, 1.28, 8.6, 1.9,
             size=53, color=WHITE, font=SERIF)
    add_text(slide, "İstihdam Masası", 0.95, 4.12, 7, 0.55,
             size=25, color=ACCENT, font=SERIF, italic=True)
    add_text(slide, "MySQL 8.4 · RDBS track · Tek proje, iki ders\n10 tablo, 5 view, 2 SP, 2 UDF, ölçülebilir sorgu planı.",
             0.95, 4.78, 8.2, 0.8, size=12, color=PAPER_DIM, font=SANS, line_spacing=1.5)
    add_text(slide, "Manisa Celal Bayar Üniversitesi · 2026", 0.95, 6.55, 8, 0.25,
             size=8, color=MUTED, font=MONO)
    add_text(slide, "SUNUM 01 / 10", 10.8, 6.55, 1.9, 0.25,
             size=8, color=MUTED, font=MONO, align=PP_ALIGN.RIGHT)

    add_text(slide, "10", 9.5, 1.35, 1.4, 0.8, size=44, color=WHITE, font=SERIF)
    add_text(slide, "TABLO", 9.55, 2.12, 1.4, 0.2, size=7, color=PAPER_DIM, font=MONO)
    add_text(slide, "5", 11.1, 1.35, 1.1, 0.8, size=44, color=WHITE, font=SERIF)
    add_text(slide, "VIEW", 11.15, 2.12, 1.1, 0.2, size=7, color=PAPER_DIM, font=MONO)
    add_text(slide, "2", 9.5, 2.75, 1.4, 0.8, size=44, color=WHITE, font=SERIF)
    add_text(slide, "SP", 9.55, 3.52, 1.4, 0.2, size=7, color=PAPER_DIM, font=MONO)
    add_text(slide, "2", 11.1, 2.75, 1.1, 0.8, size=44, color=WHITE, font=SERIF)
    add_text(slide, "UDF", 11.15, 3.52, 1.1, 0.2, size=7, color=PAPER_DIM, font=MONO)

    # ---------- 02 scope ----------
    slide = new_slide(prs, "Kapsam", "Tek proje, iki ders.", 2)
    add_text(slide, "SOA projesinin veri omurgası,\nDB dersinin RDBS track'i.", 0.65, 1.7, 6.8, 1.1,
             size=25, color=INK, font=SERIF, line_spacing=1.1)
    add_text(slide, "Ürün akışı CV, ilan, eşleştirme, başvuru ve işveren shortlist'inden geçiyor.\n"
                    "Aynı MySQL şeması hem REST/SOAP/gRPC servislerini hem DB rubriğini besliyor.\n"
                    "MsSQL/SSAS/SSIS, NoSQL ve çizge track'leri kapsam dışı; MySQL RDBS track'i tam.",
             0.65, 3.0, 6.6, 1.1, size=11.5, color=INK_2, font=SANS, line_spacing=1.55)
    add_rule(slide, 0.65, 4.35, 6.6, LINE)
    add_text(slide, "KARAR", 0.65, 4.52, 1.2, 0.2, size=7.5, color=ACCENT, font=MONO)
    add_text(slide, "Tek DB · SQL-first · ORM yok · migration + seed + EXPLAIN", 0.65, 4.75, 6.5, 0.3,
             size=10, color=INK_2, font=MONO)

    x, y, w, h = add_card(slide, 7.65, 1.7, 5.05, 4.55, INK, INK, 0.28)
    add_text(slide, "SAHADA", x, y, w, 0.22, size=7.5, color=PAPER_DIM, font=MONO)
    add_text(slide, "551", x, y + 0.35, 2.0, 0.6, size=31, color=WHITE, font=SERIF)
    add_text(slide, "ilan", x, y + 0.95, 2.0, 0.2, size=8, color=PAPER_DIM, font=MONO)
    add_text(slide, "5.001", x + 2.2, y + 0.35, 2.4, 0.6, size=31, color=WHITE, font=SERIF)
    add_text(slide, "başvuru", x + 2.2, y + 0.95, 2.4, 0.2, size=8, color=PAPER_DIM, font=MONO)
    add_text(slide, "2.153", x, y + 1.55, 2.2, 0.6, size=31, color=WHITE, font=SERIF)
    add_text(slide, "ilan gereksinimi", x, y + 2.15, 2.4, 0.2, size=8, color=PAPER_DIM, font=MONO)
    add_text(slide, "222", x + 2.2, y + 1.55, 2.2, 0.6, size=31, color=WHITE, font=SERIF)
    add_text(slide, "kullanıcı", x + 2.2, y + 2.15, 2.4, 0.2, size=8, color=PAPER_DIM, font=MONO)
    add_rule(slide, x, y + 2.65, w, RGBColor(0x44, 0x3F, 0x38))
    add_text(slide, "Rubrik karşılığı", x, y + 2.8, w, 0.2, size=7.5, color=PAPER_DIM, font=MONO)
    add_text(slide, "6+ varlık · 3NF · 5 constraint türü · 5 view · 2 SP · 2 UDF · yetki/maskeleme · front-end",
             x, y + 3.05, w, 0.8, size=10, color=WHITE, font=SANS, line_spacing=1.4)

    # ---------- 03 ERD ----------
    slide = new_slide(prs, "Veri modeli", "On varlık, tek omurga.", 3)
    # connectors first, boxes on top
    add_connector(slide, 3.35, 2.25, 3.65, 2.25)
    add_connector(slide, 4.95, 2.9, 4.95, 3.15)
    add_connector(slide, 3.35, 3.72, 3.65, 3.72)
    add_connector(slide, 1.95, 4.4, 1.95, 4.65)
    add_connector(slide, 7.85, 4.4, 7.85, 4.65)
    add_connector(slide, 9.35, 3.72, 9.55, 3.72)
    add_connector(slide, 5.0, 2.9, 4.1, 4.65, LINE)
    add_connector(slide, 9.05, 2.9, 9.05, 4.65, LINE)
    add_connector(slide, 2.1, 2.9, 3.9, 3.15, LINE)

    add_entity(slide, "cities", "PK id\nname · region", 0.65, 1.72)
    add_entity(slide, "companies", "PK id\nname · FK city_id", 3.65, 1.72)
    add_entity(slide, "skills", "PK id\nname · category", 7.0, 1.72)
    add_entity(slide, "users", "PK id\nemail · role", 0.65, 3.15)
    add_entity(slide, "candidate_profiles", "PK/FK user_id\nFK city_id · headline", 3.65, 3.15)
    add_entity(slide, "job_postings", "PK id\nFK employer/company/city", 7.0, 3.15, width=2.35)
    add_entity(slide, "applications", "PK id · FK candidate_id\nFK job_id · FK cv_id · score", 9.55, 3.15, width=3.1)
    add_entity(slide, "cvs", "PK id · FK candidate_id\ntitle · skills JSON", 0.65, 4.65)
    add_entity(slide, "candidate_skills", "PK candidate_id, skill_id\nlevel · years", 3.65, 4.65)
    add_entity(slide, "job_requirements", "PK job_id, skill_id\nweight · mandatory", 7.0, 4.65, width=2.35)

    add_text(slide, "İLİŞKİ ÖZETİ", 10.0, 4.95, 2.6, 0.2, size=7, color=ACCENT, font=MONO)
    add_text(slide, "users 1—N cvs / applications\njob_postings 1—N applications\nskills N—M candidate_skills / job_requirements\ncities 1—N companies / profiles / jobs",
             10.0, 5.2, 2.7, 1.1, size=8, color=INK_2, font=SANS, line_spacing=1.45)
    add_text(slide, "10 tablo · 3NF çekirdek · M:N köprüleri · JSON yalnız gerekçeli", 0.65, 6.28, 8.4, 0.3,
             size=9, color=MUTED, font=MONO)
    add_text(slide, "1:N ve N:M ilişkiler yabancı anahtar + köprü tablolarıyla.", 0.65, 6.55, 8.4, 0.3,
             size=9, color=MUTED, font=SANS)

    # ---------- 04 normalization ----------
    slide = new_slide(prs, "Normalizasyon", "Tekrarı veri modelinde çöz.", 4)
    add_text(slide, "3NF", 0.65, 1.65, 2.6, 1.2, size=72, color=ACCENT, font=SERIF)
    add_text(slide, "Çekirdek ilişkilerde tekrar eden skill metni yok;\n"
                    "şehir, şirket ve yetkinlik boyutları ayrı tablolarda.\n"
                    "M:N ilişkiler yalnızca köprü tablolarında yaşıyor.",
             0.65, 3.0, 4.0, 1.5, size=11.5, color=INK_2, font=SANS, line_spacing=1.55)
    add_text(slide, "BİLİNÇLİ JSON", 0.65, 4.85, 2.2, 0.2, size=7.5, color=ACCENT, font=MONO)
    add_text(slide, "CV deneyim/eğitim/proje detayları değişken şemalı;\n"
                    "Jooble ham payload'ı kaynak sadakati için JSON.\n"
                    "Skor bileşenleri başvuru anı snapshot'ı.",
             0.65, 5.1, 4.0, 1.1, size=9.5, color=MUTED, font=SANS, line_spacing=1.45)

    x, y, w, h = add_card(slide, 5.0, 1.7, 7.65, 2.25)
    add_text(slide, "BOYUTLAR", x, y, w, 0.2, size=7.5, color=ACCENT, font=MONO)
    add_text(slide, "users · cities · companies · skills", x, y + 0.3, w, 0.45, size=22, color=INK, font=SERIF)
    add_text(slide, "Her boyut tek yerde; ilan ve CV bu boyutlara FK ile bağlanır.", x, y + 0.85, w, 0.35,
             size=9.5, color=MUTED, font=SANS)

    x, y, w, h = add_card(slide, 5.0, 4.15, 7.65, 1.75)
    add_text(slide, "KÖPRÜLER", x, y, w, 0.2, size=7.5, color=ACCENT, font=MONO)
    add_text(slide, "candidate_skills  ·  job_requirements", x, y + 0.3, w, 0.4, size=20, color=INK, font=SERIF)
    add_text(slide, "Aday ↔ yetkinlik ve ilan ↔ gereksinim; composite PK, tekrar yok.", x, y + 0.8, w, 0.35,
             size=9.5, color=MUTED, font=SANS)
    add_text(slide, "Uygulama skoru türetilmiş veri: applications.match_components\n"
                    "başvuru anında dondurulur; sonradan değişen CV skoru geçmişi bozmaz.",
             5.0, 6.15, 7.4, 0.6, size=8.5, color=MUTED, font=SANS, line_spacing=1.35)

    # ---------- 05 constraints ----------
    slide = new_slide(prs, "Bütünlük", "Kurallar şemada, uygulamada değil.", 5)
    data = [
        ["TÜR", "ÖRNEK", "ETKİ"],
        ["PRIMARY KEY", "users.id · applications.id", "Satır kimliği"],
        ["FOREIGN KEY", "applications.job_id → job_postings.id", "Yetim başvuru yok"],
        ["UNIQUE", "applications(candidate_id, job_id)", "Çift başvuru engeli"],
        ["CHECK", "match_score BETWEEN 0 AND 100", "Skor aralığı"],
        ["NOT NULL", "cvs.title · applications.match_score", "Eksik kayıt yok"],
        ["DEFAULT", "job_postings.status = 'open'", "Tutarlı başlangıç"],
    ]
    add_table(slide, data, 0.65, 1.75, 7.7, [1.55, 4.2, 1.95], row_height=0.5, font_size=9.5)
    add_text(slide, "6 farklı kısıt türü · 20+ constraint · composite unique", 0.65, 5.3, 7.6, 0.3,
             size=9, color=MUTED, font=MONO)

    x, y, w, h = add_card(slide, 8.65, 1.75, 4.05, 3.95)
    add_text(slide, "ON DELETE STRATEJİSİ", x, y, w, 0.2, size=7.5, color=ACCENT, font=MONO)
    add_text(slide, "CASCADE", x, y + 0.35, 1.6, 0.2, size=8, color=OLIVE, font=MONO)
    add_text(slide, "users → cvs / applications\njob_postings → applications", x, y + 0.6, w, 0.5,
             size=9.5, color=INK_2, font=SANS, line_spacing=1.4)
    add_text(slide, "SET NULL", x, y + 1.35, 1.6, 0.2, size=8, color=AMBER, font=MONO)
    add_text(slide, "companies / cities → job_postings", x, y + 1.6, w, 0.35,
             size=9.5, color=INK_2, font=SANS)
    add_text(slide, "RESTRICT", x, y + 2.2, 1.6, 0.2, size=8, color=ACCENT, font=MONO)
    add_text(slide, "applications.cv_id → cvs.id\n(aktif başvuru CV'siz kalmaz)", x, y + 2.45, w, 0.55,
             size=9.5, color=INK_2, font=SANS, line_spacing=1.4)
    add_text(slide, "Stored procedure duplicate kontrolünü\nerken SIGNAL ile bildirir.", x, y + 3.15, w, 0.45,
             size=8.5, color=MUTED, font=SANS, line_spacing=1.35)

    # ---------- 06 objects ----------
    slide = new_slide(prs, "Veritabanı nesneleri", "Her nesne bir ürün akışında.", 6)
    data = [
        ["TÜR", "AD", "GÖREV / KULLANIM"],
        ["VIEW", "vw_job_catalog", "İlan + şirket + şehir + gereksinim sayısı"],
        ["VIEW", "vw_employer_shortlist", "Maskeli e-posta + skill overlap"],
        ["VIEW", "vw_candidate_gap_report", "Başvurulan ilanda eksik yetkinlik"],
        ["VIEW", "vw_city_skill_demand", "Şehir × yetkinlik talebi"],
        ["VIEW", "vw_application_funnel", "Başvuru / shortlist / mülakat dönüşümü"],
        ["SP", "sp_apply_to_job", "Duplicate kontrolü + başvuru insert"],
        ["SP", "sp_set_application_status", "Geçerli durum kontrolü + update"],
        ["UDF", "fn_mask_email", "c***@example.com"],
        ["UDF", "fn_skill_overlap_score", "CV ↔ ilan yetkinlik yüzdesi"],
    ]
    add_table(slide, data, 0.65, 1.72, 8.15, [0.8, 3.05, 4.3], row_height=0.43, font_size=8.8, header_size=7.5)
    x, y, w, h = add_card(slide, 9.1, 1.72, 3.6, 4.3, INK, INK, 0.24)
    add_text(slide, "ÇAĞRI KANITI", x, y, w, 0.2, size=7.5, color=PAPER_DIM, font=MONO)
    add_text(slide, "5 view\n2 SP\n2 UDF", x, y + 0.3, w, 1.4, size=29, color=WHITE, font=SERIF, line_spacing=1.05)
    add_text(slide, "Uygulama repository'leri SP'yi çağırır;\nview'lar işveren/BI ekranlarını besler.",
             x, y + 2.3, w, 0.8, size=9, color=PAPER_DIM, font=SANS, line_spacing=1.4)
    add_text(slide, "Dekoratif nesne yok.", x, y + 3.55, w, 0.25, size=8, color=ACCENT, font=MONO)

    # ---------- 07 performance ----------
    slide = new_slide(prs, "Sorgu performansı", "Planı ölç, sort'u kaldır.", 7)
    add_code(slide,
             "Q1  WHERE source = 'jooble'\n"
             "     ORDER BY posted_at DESC\n\n"
             "ÖNCE  Sort: posted_at DESC\n"
             "      -> uq_job_source_external\n\n"
             "SONRA Index lookup: idx_job_source_posted\n"
             "      (reverse) · sort yok\n\n"
             "Q2  WHERE job_id = ?\n"
             "     ORDER BY match_score DESC,\n"
             "              applied_at ASC\n\n"
             "ÖNCE  Sort: score, applied_at\n"
             "SONRA Index lookup:\n"
             "      idx_application_job_rank\n",
             0.65, 1.72, 6.35, 4.65, size=8.4)
    add_text(slide, "Q1 FEED", 7.35, 1.72, 2.6, 0.2, size=7.5, color=MUTED, font=MONO)
    add_text(slide, "0.256 → 0.199 ms", 7.35, 1.96, 2.8, 0.35, size=17.5, color=INK, font=SERIF)
    add_text(slide, "SORT KALDIRILDI", 7.35, 2.38, 2.6, 0.2, size=7, color=ACCENT, font=MONO)
    add_text(slide, "Q2 SHORTLIST", 10.2, 1.72, 2.5, 0.2, size=7.5, color=MUTED, font=MONO)
    add_text(slide, "0.895 → 0.736 ms", 10.2, 1.96, 2.7, 0.35, size=17.5, color=INK, font=SERIF)
    add_text(slide, "SORT KALDIRILDI", 10.2, 2.38, 2.5, 0.2, size=7, color=ACCENT, font=MONO)
    add_rule(slide, 7.35, 2.8, 5.3, LINE)
    add_text(slide, "Q3  aday başvuruları", 7.35, 2.95, 2.4, 0.2, size=7.5, color=ACCENT, font=MONO)
    add_text(slide, "0.141 ms · idx_application_candidate (reverse) · sort yok", 7.35, 3.18, 5.1, 0.3,
             size=9.5, color=INK_2, font=SANS)
    add_text(slide, "Q4  şehir × yetkinlik view", 7.35, 3.62, 3.0, 0.2, size=7.5, color=ACCENT, font=MONO)
    add_text(slide, "121 grup · 2.153 gereksinim · ~8.9 ms\nÖlçek büyürse özet tablo + periyodik yenileme.",
             7.35, 3.85, 5.2, 0.6, size=9.5, color=INK_2, font=SANS, line_spacing=1.4)
    add_rule(slide, 7.35, 4.55, 5.3, LINE)
    add_text(slide, "VERİ SETİ", 7.35, 4.72, 2.0, 0.2, size=7.5, color=ACCENT, font=MONO)
    add_text(slide, "551 ilan · 5.001 başvuru · 2.153 gereksinim\n"
                    "Filtreler SQL'de; 551 satır uygulamaya çekilip JS'te filtrelenmiyor.",
             7.35, 4.95, 5.2, 0.7, size=9.5, color=INK_2, font=SANS, line_spacing=1.4)
    add_text(slide, "EXPLAIN ANALYZE · MySQL 8.4.9 · ham çıktı docs/performance-before.txt / after.txt",
             0.65, 6.48, 8.2, 0.25, size=8, color=MUTED, font=MONO)

    # ---------- 08 security ----------
    slide = new_slide(prs, "Güvenlik", "Maskeleme görünür, yetki rolde.", 8)
    roles = [
        ("role_candidate", "vw_job_catalog\nvw_candidate_gap_report", OLIVE),
        ("role_employer", "vw_employer_shortlist\nvw_application_funnel", AMBER),
        ("role_bi", "vw_city_skill_demand\nvw_job_catalog\nvw_application_funnel", ACCENT),
    ]
    xpos = 0.65
    for name, grants, color in roles:
        add_rect(slide, xpos, 1.72, 2.55, 1.95, CARD, LINE)
        add_rect(slide, xpos, 1.72, 0.045, 1.95, color)
        add_text(slide, name, xpos + 0.18, 1.86, 2.2, 0.25, size=11, color=INK, font=SERIF, bold=True)
        add_text(slide, grants, xpos + 0.18, 2.25, 2.2, 0.95, size=7.5, color=INK_2, font=MONO, line_spacing=1.4)
        xpos += 2.75

    x, y, w, h = add_card(slide, 0.65, 4.0, 7.5, 2.4)
    add_text(slide, "MASKELEME", x, y, w, 0.2, size=7.5, color=ACCENT, font=MONO)
    add_text(slide, "fn_mask_email + vw_employer_shortlist", x, y + 0.3, w, 0.35, size=17, color=INK, font=SERIF)
    add_text(slide, "candidate@example.com  →  c***@example.com\n"
                    "Employer rolü tabloya değil view'a erişir; e-posta maskeli gelir.",
             x, y + 0.78, w, 0.55, size=9, color=INK_2, font=SANS, line_spacing=1.4)
    add_text(slide, "MySQL'de native RLS/DDM yok:\n"
                    "satır filtresi uygulama/JWT katmanında,\n"
                    "kolon maskeleme view + UDF + GRANT ile.",
             x, y + 1.4, w, 0.8, size=8.5, color=MUTED, font=SANS, line_spacing=1.4)

    x, y, w, h = add_card(slide, 8.4, 4.0, 4.3, 2.4, INK, INK, 0.24)
    add_text(slide, "MSSQL KARŞILIĞI", x, y, w, 0.2, size=7.5, color=PAPER_DIM, font=MONO)
    add_text(slide, "DDM  →  view + UDF + GRANT\n"
                    "EXECUTE AS  →  CREATE ROLE / GRANT\n"
                    "RLS  →  JWT + uygulama filtresi\n"
                    "SQL Agent  →  MySQL Event Scheduler",
             x, y + 0.32, w, 1.3, size=9, color=WHITE, font=MONO, line_spacing=1.6)
    add_text(slide, "Sunumda soru gelirse: MySQL karşılığı budur.", x, y + 1.75, w, 0.3,
             size=8, color=ACCENT, font=MONO)

    # ---------- 09 product ----------
    slide = new_slide(prs, "Ürün", "Aynı masa, yeni arayüz.", 9)
    images = [
        ("ui-login.png", "Giriş · aday / işveren"),
        ("ui-jobs.png", "İlan akışı · SQL filtreleri"),
        ("ui-applicants.png", "İşveren · skora göre aday havuzu"),
    ]
    xpos = 0.65
    for filename, caption in images:
        path = DOCS / filename
        if path.exists():
            add_rect(slide, xpos, 1.72, 3.95, 2.35, CARD, LINE)
            add_image_fit(slide, path, xpos + 0.06, 1.78, 3.83, 2.23)
            add_text(slide, caption, xpos, 4.15, 3.95, 0.3, size=8.5, color=MUTED, font=MONO)
        xpos += 4.12
    add_rule(slide, 0.65, 4.72, 12.02, LINE)
    add_text(slide, "CV → ilan → eşleşme → başvuru → shortlist → mülakat", 0.65, 4.95, 9.0, 0.5,
             size=22, color=INK, font=SERIF)
    add_text(slide, "Arayüz Vue 3; veri REST API; skor MySQL'e snapshot; SOAP/gRPC aynı CV üzerinde.",
             0.65, 5.55, 8.8, 0.35, size=9.5, color=MUTED, font=SANS)
    add_text(slide, "Yeni UI: kâğıt/mürekkep/vermillion · serif başlık · monospace etiket", 0.65, 6.15, 8.8, 0.3,
             size=8.5, color=ACCENT, font=MONO)

    # ---------- 10 rubric / close ----------
    slide = new_slide(prs, "Teslim", "Rubrik masada, kanıt repoda.", 10)
    data = [
        ["İSTER", "KANIT"],
        ["6+ varlık / normalizasyon", "10 tablo · 3NF · köprü tabloları"],
        ["5 constraint / 3 tür", "PK, FK, UNIQUE, CHECK, NOT NULL, DEFAULT"],
        ["2 SP · 5 view · 2 UDF", "Ürün repository'leri + rapor view'ları"],
        ["Sorgu performansı", "EXPLAIN ANALYZE · önce/sonra · index"],
        ["Yetki + maskeleme", "3 rol · view + fn_mask_email · GRANT"],
        ["Front-end", "Vue 3 · aday/işveren panelleri"],
    ]
    add_table(slide, data, 0.65, 1.72, 7.6, [3.1, 4.5], row_height=0.52, font_size=9.2)
    x, y, w, h = add_card(slide, 8.55, 1.72, 4.15, 3.5, INK, INK, 0.26)
    add_text(slide, "DEMO YOLU", x, y, w, 0.2, size=7.5, color=PAPER_DIM, font=MONO)
    add_text(slide, "01  CV oluştur\n02  PDF yükle\n03  İlanı aç\n04  Skoru gör\n05  Başvur\n06  Shortlist",
             x, y + 0.35, w, 2.1, size=12, color=WHITE, font=SANS, line_spacing=1.55)
    add_text(slide, "docs/performance-evidence.md\ndocs/db-schema.md\ndocs/db-ders-uyumu.md",
             x, y + 2.45, w, 0.8, size=7.8, color=PAPER_DIM, font=MONO, line_spacing=1.7)
    add_text(slide, "Veri, akışın arkasında.", 0.65, 5.65, 8.0, 0.7, size=30, color=INK, font=SERIF)
    add_text(slide, "Sorular?", 0.65, 6.35, 3.0, 0.4, size=20, color=ACCENT, font=SERIF, italic=True)
    add_text(slide, "Manisa Celal Bayar Üniversitesi · Yazılım Mühendisliği · 2026", 0.65, 6.82, 8.0, 0.2,
             size=7.5, color=MUTED, font=MONO)

    prs.save(OUT)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    build()
