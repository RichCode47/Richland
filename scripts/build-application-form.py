"""Build KPOU's branded, fillable application booklet from confirmed catalogue data."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle
import json, subprocess

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "assets" / "downloads" / "KPOU_Application_Form.pdf"
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
PROGRAMS = json.loads(subprocess.check_output(["node", "-e", "console.log(JSON.stringify(require('./programs').programs))"], cwd=ROOT, text=True))
W, H = A4
M = 42
CONTENT = W - 2*M
NAVY = colors.HexColor("#192746")
TEAL = colors.HexColor("#0a9cab")
INK = colors.HexColor("#1d2924")
MUTED = colors.HexColor("#68716a")
LINE = colors.HexColor("#d6dce3")
PAPER = colors.HexColor("#f6f4ee")
FACEBOOK = "https://www.facebook.com/kings-and-priests-school-of-ministry-104985781959791"
c = canvas.Canvas(str(OUTPUT), pagesize=A4, pageCompression=1)
c.setTitle("KPOU - University Overview and Application Form")
c.setAuthor("Kings and Priests Online University")
c.setSubject("Programme overview and fillable applicant registration form")
style = ParagraphStyle("body", fontName="Helvetica", fontSize=10, leading=15, textColor=INK)
small = ParagraphStyle("small", parent=style, fontSize=8.5, leading=12, textColor=MUTED)

def paragraph(text, x, top, width=CONTENT, fmt=style):
    p = Paragraph(text, fmt)
    _, height = p.wrap(width, 1000)
    p.drawOn(c, x, top-height)
    return height

def header(title, number):
    c.setFillColor(NAVY); c.rect(0, H-117, W, 117, fill=1, stroke=0)
    c.setFillColor(colors.white); c.roundRect(M-4, H-94, 69, 69, 7, fill=1, stroke=0)
    c.drawImage(str(ROOT/"assets/kpou-logo.png"), M, H-90, 61, 61, preserveAspectRatio=True, anchor="c", mask="auto")
    c.setFillColor(colors.white); c.setFont("Helvetica-Bold", 16)
    c.drawString(123, H-43, "KINGS & PRIESTS")
    c.setFont("Helvetica-Bold", 12); c.drawString(123, H-62, "ONLINE UNIVERSITY")
    c.setFont("Helvetica", 9); c.drawString(123, H-81, "Faith. Learning. Leadership.")
    c.setFillColor(TEAL); c.rect(0, H-122, W, 5, fill=1, stroke=0)
    c.setFont("Helvetica-Bold", 11); c.drawString(M, H-148, title)
    c.setStrokeColor(LINE); c.line(M, 54, W-M, 54)
    c.setFillColor(MUTED); c.setFont("Helvetica", 8)
    c.drawString(M, 39, "KPOU | Applicant information and university use")
    c.drawRightString(W-M, 39, f"{number} / 3")

def section(label, y):
    c.setFillColor(PAPER); c.roundRect(M, y-24, CONTENT, 25, 4, fill=1, stroke=0)
    c.setFillColor(NAVY); c.setFont("Helvetica-Bold", 10); c.drawString(M+10, y-16, label)

def field(name, label, x, y, width, height=26, multiline=False, maxlen=200, required=False):
    c.setFillColor(INK); c.setFont("Helvetica", 9); c.drawString(x, y+height+7, label + (" *" if required else ""))
    c.acroForm.textfield(name=name, tooltip=label, x=x, y=y, width=width, height=height,
        borderWidth=0.7, borderStyle="solid", borderColor=LINE, fillColor=colors.HexColor("#f8fafc"),
        textColor=INK, fontName="Helvetica", fontSize=10, maxlen=maxlen,
        fieldFlags=(4096 if multiline else 0) + (2 if required else 0), forceBorder=True)

def checkbox(name, text, y):
    c.acroForm.checkbox(name=name, tooltip=text, x=M, y=y-14, size=13, borderWidth=0.8,
        borderColor=NAVY, fillColor=colors.white, textColor=NAVY, buttonStyle="check", forceBorder=True)
    paragraph(text, M+23, y+1, CONTENT-23)

# Page 1: confirmed university information and catalogue.
header("UNIVERSITY OVERVIEW & APPLICATION GUIDE", 1)
paragraph("Kings &amp; Priests Online University (KPOU) presents online programmes in theology, ministry and Christian leadership. Explore the catalogue below and contact admissions to confirm current entry requirements and availability.", M, 668)
section("PROGRAMME CATALOGUE", 602)
y = 550
for level, label in [("diploma", "DIPLOMA PROGRAMMES"), ("bachelor", "BACHELOR'S DEGREE PROGRAMMES"), ("master", "MASTER'S DEGREE PROGRAMMES")]:
    c.setFillColor(TEAL); c.setFont("Helvetica-Bold", 9.5); c.drawString(M, y, label); y -= 22
    for p in [p for p in PROGRAMS if p["credentialLevel"] == level]:
        c.setFillColor(INK); c.setFont("Helvetica", 10); c.drawString(M+9, y, "- " + p["name"]); y -= 20
    y -= 13
section("BEFORE YOU APPLY", 247)
paragraph("Confirm your preferred programme, available intake, entry requirements, duration and tuition arrangements directly with admissions. Complete pages 2-3, save a copy and use the private submission channel confirmed by KPOU. An application is not an offer of admission.", M, 206)
c.setFillColor(PAPER); c.roundRect(M, 80, CONTENT, 67, 6, fill=1, stroke=0)
c.setFillColor(NAVY); c.setFont("Helvetica-Bold", 10); c.drawString(M+12, 128, "CONTACT ADMISSIONS")
c.setFont("Helvetica", 10); c.drawString(M+12, 109, "+260 960 902 626  |  +260 970 782 181")
c.setFillColor(TEAL); c.setFont("Helvetica", 9); c.drawString(M+12, 91, "Facebook: Kings and Priests School of Ministry")
c.linkURL(FACEBOOK, (M+12, 87, W-M-12, 102), relative=0, thickness=0)
c.showPage()

# Page 2: programme, personal and educational details.
header("APPLICATION FORM | PROGRAMME & APPLICANT DETAILS", 2)
paragraph("Complete this form digitally in a PDF reader, or print clearly. Fields marked * are required. Select only one programme. Enter the intake title confirmed by admissions.", M, 668, fmt=small)
section("1. PROGRAMME SELECTION", 623)
options = [(p["credentialName"] + " in " + p["name"], p["slug"]) for p in PROGRAMS]
c.setFillColor(INK); c.setFont("Helvetica", 9); c.drawString(M, 575, "Programme *")
c.acroForm.choice(name="programSlug", tooltip="Choose one KPOU programme", options=[("Select a programme", "select")]+options,
    value="select", x=M, y=540, width=CONTENT, height=27, borderWidth=0.7, borderColor=LINE,
    fillColor=colors.HexColor("#f8fafc"), textColor=INK, fontName="Helvetica", fontSize=8.5, forceBorder=True, fieldFlags="combo required")
field("intakeTitle", "Preferred intake (confirm with admissions)", M, 481, CONTENT, maxlen=160, required=True)
section("2. PERSONAL INFORMATION", 452)
field("fullName", "Full name", M, 390, CONTENT, maxlen=160, required=True)
gap=18; half=(CONTENT-gap)/2
field("email", "Email address", M, 330, half, maxlen=254, required=True)
field("phone", "Telephone (include country code)", M+half+gap, 330, half, maxlen=30, required=True)
field("country", "Country of residence", M, 270, half, maxlen=100, required=True)
field("city", "Town / city", M+half+gap, 270, half, maxlen=100, required=True)
section("3. EDUCATIONAL BACKGROUND", 241)
field("highestQualification", "Highest qualification", M, 180, CONTENT, maxlen=200, required=True)
field("institution", "School / institution", M, 120, CONTENT, maxlen=200)
paragraph("Please continue to page 3 for your statement and declaration. Attach qualifications or other supporting documents when requested by admissions.", M, 94, fmt=small)
c.showPage()

# Page 3: statement, declaration and private submission guidance.
header("APPLICATION FORM | STATEMENT & DECLARATION", 3)
section("4. STATEMENT OF PURPOSE", 668)
paragraph("Tell us why you wish to study this programme and how you intend to use your learning. You may include relevant ministry, leadership or work experience.", M, 626)
field("personalStatement", "Your statement (optional)", M, 363, CONTENT, height=220, multiline=True, maxlen=1400)
section("5. APPLICANT DECLARATION", 338)
checkbox("informationDeclaration", "I confirm that the information I have supplied is accurate to the best of my knowledge. I understand that admissions may request supporting documents and that submitting this form does not guarantee admission.", 291)
checkbox("processingConsent", "I consent to KPOU using the information on this form to assess my application and contact me about the admissions process.", 220)
field("signatureName", "Applicant signature / typed full name", M, 126, CONTENT-170, maxlen=160, required=True)
field("declarationDate", "Date (DD / MM / YYYY)", W-M-152, 126, 152, maxlen=20, required=True)
paragraph("Save your completed PDF before returning it through the private submission channel confirmed by admissions. To confirm current requirements, call +260 960 902 626 or +260 970 782 181.", M, 100, fmt=small)
c.save()
print(str(OUTPUT))
print("Pages: 3 | Fields:", len(c.acroForm.fields))
