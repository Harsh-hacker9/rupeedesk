"""Prints the page count of the report as Microsoft Word lays it out.

Run from the youpi-pay folder:  python scripts/count-pages.py [path.docx]
"""

import os
import sys
import win32com.client

path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "RupeeDesk-Project-Report.docx",
)
path = os.path.abspath(path)

word = win32com.client.DispatchEx("Word.Application")
word.Visible = False
word.DisplayAlerts = 0
try:
    doc = word.Documents.Open(path, ReadOnly=True)
    doc.Repaginate()
    pages = doc.ComputeStatistics(2)  # wdStatisticPages
    words = doc.ComputeStatistics(0)  # wdStatisticWords
    print("file :", path)
    print("pages:", pages)
    print("words:", words)
    last = doc.Paragraphs(doc.Paragraphs.Count).Range
    print("last para page:", last.Information(3))  # wdActiveEndPageNumber
    try:
        print("last para y   :", round(last.Information(6), 1))  # vertical position, points
    except Exception:
        pass
    doc.Close(False)
finally:
    word.Quit()
