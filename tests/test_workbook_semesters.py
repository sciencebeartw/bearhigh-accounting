import sys
import unittest
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src/import"))
from build_master_import import fee_course_score, payment_date_for_fee, infer_term
from scan_workbook import parse_sheet


class WorkbookSemestersTest(unittest.TestCase):
    def test_course_start_note_does_not_change_semester(self):
        self.assertEqual(infer_term('115學年度上學期（文科學測從高二下學期開始）', ''), '115學年度上學期')

    def test_merged_semester_stops_at_the_actual_boundary(self):
        xml = """<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
            <sheetData><row r="1"><c r="D1" t="s"><v>0</v></c>
            <c r="G1" t="s"><v>1</v></c></row></sheetData>
            <mergeCells><mergeCell ref="D1:E1"/><mergeCell ref="G1:J1"/></mergeCells>
            </worksheet>"""
        with ZipFile(BytesIO(), "w") as z:
            z.writestr("sheet.xml", xml)
            cells = parse_sheet(z, "sheet.xml", ["上學期", "下學期"], expand_first_row=True)
        self.assertEqual(cells[1, 5], "上學期")
        self.assertNotIn((1, 6), cells)
        self.assertEqual(cells[1, 9], "下學期")

    def test_other_semester_does_not_supply_a_course_or_payment_date(self):
        fee = {"group": "下學期", "column": "J", "header": "英文學收"}
        course = {"normalizedGroup": "上學期", "columnIndex": 9, "subject": "英文"}
        self.assertIsNone(fee_course_score(fee, course))
        self.assertEqual(payment_date_for_fee(fee, [
            {"group": "上學期", "column": "K", "kind": "payment_date", "value": "46000"}
        ]), "")


if __name__ == "__main__":
    unittest.main()
