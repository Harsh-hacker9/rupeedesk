"""Exports the report to PDF with Word and renders a few pages to PNG for a visual check.

Run from the youpi-pay folder:  python scripts/check-report-layout.py
"""

import os
import tempfile
import win32com.client

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
docx = os.path.join(HERE, "RupeeDesk-Project-Report.docx")
out = os.path.join(tempfile.gettempdir(), "rupeedesk-report-check")
os.makedirs(out, exist_ok=True)
pdf = os.path.join(out, "report.pdf")

word = win32com.client.DispatchEx("Word.Application")
word.Visible = False
word.DisplayAlerts = 0
try:
    doc = word.Documents.Open(docx, ReadOnly=True)
    doc.ExportAsFixedFormat(pdf, 17, False, 0, 0, 0, 0)  # 17 = wdExportFormatPDF
    pages = doc.ComputeStatistics(2)
    doc.Close(False)
finally:
    word.Quit()

print("pdf:", pdf, "pages:", pages)

import pypdfium2 as pdfium

pd = pdfium.PdfDocument(pdf)
for i in range(len(pd)):
    img = pd[i].render(scale=1.4).to_pil()
    img.save(os.path.join(out, "page-%02d.png" % (i + 1)))
print("rendered pages:", len(pd))
print("dir:", out)
