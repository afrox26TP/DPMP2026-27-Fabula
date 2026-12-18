# export rukopisu do Markdownu a DOCX: nazev projektu a kapitoly za sebou podle position (docs/02)
import re
import zipfile
from io import BytesIO
from urllib.parse import quote
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, Response

from auth import current_user
from db import get_db
from projects import own_project
from styles import Id

router = APIRouter(prefix="/api")
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
P, R = "http://schemas.openxmlformats.org/package/2006", "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml"
PARTS = {  # nejmensi balicek DOCX (Office Open XML): typy souboru, vazby a styly, text je ve word/document.xml
    "[Content_Types].xml": f'<Types xmlns="{P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    f'<Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="{DOCX}.document.main+xml"/>'
    f'<Override PartName="/word/styles.xml" ContentType="{DOCX}.styles+xml"/></Types>',
    "_rels/.rels": f'<Relationships xmlns="{P}/relationships"><Relationship Id="rId1" Type="{R}/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/_rels/document.xml.rels": f'<Relationships xmlns="{P}/relationships"><Relationship Id="rId1" Type="{R}/styles" Target="styles.xml"/></Relationships>',
    "word/styles.xml": f'<w:styles {W}><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>'
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/></w:pPr></w:style>'
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="480"/><w:jc w:val="center"/></w:pPr><w:rPr><w:sz w:val="56"/></w:rPr></w:style>'
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:pageBreakBefore/><w:spacing w:after="360"/>'
    '<w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style></w:styles>',
}
A4 = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>'


def manuscript(db, project_id, user):
    name = own_project(db, project_id, user)["name"]
    rows = db.execute("SELECT title, text FROM chapters WHERE project_id = ? ORDER BY position, id", (project_id,))
    return name, [(row["title"] or f"Chapter {i}", row["text"].strip()) for i, row in enumerate(rows, 1)]


def download(content, name, extension, media_type):
    # filename* (RFC 6266) unese i diakritiku v nazvu projektu
    return Response(content, media_type=media_type, headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name, safe='')}.{extension}"})


@router.get("/projects/{project_id}/export.md")
def export_markdown(project_id: Id, user=Depends(current_user), db=Depends(get_db)):
    name, chapters = manuscript(db, project_id, user)
    parts = [f"# {name}"] + [part for title, text in chapters for part in (f"## {title}", text) if part]
    return download("\n\n".join(parts) + "\n", name, "md", "text/markdown")


def paragraph(text, style=""):
    text = escape(re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]", "", text))  # znaky, ktere XML nepovoluje, by Word odmitl
    style = f'<w:pPr><w:pStyle w:val="{style}"/></w:pPr>' if style else ""
    return f'<w:p>{style}<w:r><w:t xml:space="preserve">{text}</w:t></w:r></w:p>'


@router.get("/projects/{project_id}/export.docx")
def export_docx(project_id: Id, user=Depends(current_user), db=Depends(get_db)):
    name, chapters = manuscript(db, project_id, user)
    body = [paragraph(name, "Title")]
    for title, text in chapters:  # kazda kapitola od nove stranky, odstavec = neprazdny radek textu
        body += [paragraph(title, "Heading1"), *(paragraph(line) for line in text.splitlines() if line.strip())]
    file = BytesIO()
    with zipfile.ZipFile(file, "w", zipfile.ZIP_DEFLATED) as docx:
        for path, xml in {**PARTS, "word/document.xml": f'<w:document {W}><w:body>{"".join(body)}{A4}</w:body></w:document>'}.items():
            docx.writestr(path, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + xml)
    return download(file.getvalue(), name, "docx", f"{DOCX}.document")
