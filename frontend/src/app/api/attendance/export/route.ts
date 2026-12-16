import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceUser } from "@/lib/server-session";
import { createZip } from "@/lib/zip";

export const runtime = "nodejs";

const xml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]!);
const columnName = (number: number) => {
  let name = "";
  for (let value = number; value > 0; value = Math.floor((value - 1) / 26)) name = String.fromCharCode(65 + (value - 1) % 26) + name;
  return name;
};
type Cell = { value: unknown; style?: number };
function worksheet(rows: Cell[][], widths: number[], merges: string[] = [], filter?: string) {
  const rowXml = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}"${rowIndex === 0 ? ' ht="32" customHeight="1"' : ""}>${row.map((cell, colIndex) => {
    const ref = `${columnName(colIndex + 1)}${rowIndex + 1}`;
    return `<c r="${ref}" t="inlineStr"${cell.style ? ` s="${cell.style}"` : ""}><is><t xml:space="preserve">${xml(cell.value)}</t></is></c>`;
  }).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${rowXml}</sheetData>${filter ? `<autoFilter ref="${filter}"/>` : ""}${merges.length ? `<mergeCells count="${merges.length}">${merges.map(ref => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>` : ""}</worksheet>`;
}

const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5"><font><sz val="11"/><name val="Aptos"/><color rgb="FF263746"/></font><font><b/><sz val="19"/><name val="Aptos Display"/><color rgb="FFFFFFFF"/></font><font><sz val="10"/><name val="Aptos"/><color rgb="FFCFDFE7"/></font><font><b/><sz val="10"/><name val="Aptos"/><color rgb="FFFFFFFF"/></font><font><b/><sz val="11"/><name val="Aptos"/><color rgb="FF16704F"/></font></fonts><fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF143344"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E6070"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF2F5"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6F5EC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF4D8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD5E2E8"/></left><right style="thin"><color rgb="FFD5E2E8"/></right><top style="thin"><color rgb="FFD5E2E8"/></top><bottom style="thin"><color rgb="FFD5E2E8"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="3" fillId="6" borderId="1" xfId="0" applyFill="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export async function GET(request: Request) {
  const session = await requireWorkspaceUser();
  const user = await prisma.user.findUnique({ where: { id: session.id }, select: { id: true, role: true, status: true, companyId: true, company: { select: { name: true } } } });
  if (!user || user.status !== "ACTIVE" || !user.companyId || !user.company || !["OWNER", "STAFF"].includes(user.role)) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const month = params.get("month") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Choose a valid attendance month." }, { status: 400 });
  const staffId = params.get("staffId") ?? "";
  if (staffId && user.role !== "OWNER") return NextResponse.json({ error: "Only workspace owners can filter staff reports." }, { status: 403 });
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 1));
  const [records, holidays] = await Promise.all([
    prisma.attendanceRecord.findMany({ where: { companyId: user.companyId, date: { gte: start, lt: end }, ...(user.role === "STAFF" ? { userId: user.id } : {}), ...(staffId ? { userId: staffId } : {}) }, include: { user: { select: { name: true, email: true } } }, orderBy: [{ date: "asc" }, { user: { name: "asc" } }] }),
    prisma.attendanceHoliday.findMany({ where: { companyId: user.companyId, date: { gte: start, lt: end } }, orderBy: { date: "asc" } }),
  ]);
  const present = records.filter(record => record.status === "PRESENT").length;
  const absent = records.length - present;
  const monthTitle = new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" });
  const generated = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  const summaryLabel = staffId ? "Filtered staff report" : user.role === "STAFF" ? "Personal attendance report" : "Workspace attendance report";
  const recordRows: Cell[][] = [
    [{ value: `${user.company.name} | Attendance Report`, style: 1 }],
    [{ value: `${monthTitle} · ${summaryLabel}`, style: 2 }],
    [{ value: `Recorded entries: ${records.length}     Present: ${present}     Absent: ${absent}`, style: 2 }],
    [{ value: `Generated ${generated} (IST)`, style: 2 }],
    [{ value: "Attendance records", style: 1 }],
    ["No.", "Staff member", "Email", "Date", "Status"].map(value => ({ value, style: 3 })),
    ...records.map((record, index) => [
      { value: index + 1, style: 4 }, { value: record.user.name ?? record.user.email, style: 4 }, { value: record.user.email, style: 4 },
      { value: record.date.toISOString().slice(0, 10), style: 4 },
      { value: record.status === "PRESENT" ? "Present" : "Absent", style: record.status === "PRESENT" ? 5 : 6 },
    ]),
  ];
  const holidayRows: Cell[][] = [
    [{ value: `${user.company.name} | Company Holidays`, style: 1 }],
    [{ value: `${monthTitle} · Scheduled company holidays (Sundays are automatic holidays)`, style: 2 }],
    [{ value: `Company holidays: ${holidays.length}`, style: 2 }],
    [{ value: `Generated ${generated} (IST)`, style: 2 }],
    [{ value: "Scheduled company holidays", style: 1 }],
    ["No.", "Date", "Holiday name"].map(value => ({ value, style: 3 })),
    ...(holidays.length ? holidays.map((holiday, index) => [{ value: index + 1, style: 4 }, { value: holiday.date.toISOString().slice(0, 10), style: 4 }, { value: holiday.name, style: 4 }]) : [[{ value: "—", style: 4 }, { value: "No company holidays recorded", style: 4 }, { value: "", style: 4 }]]),
  ];
  const files = [
    { name: "[Content_Types].xml", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: "_rels/.rels", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Attendance Records" sheetId="1" r:id="rId1"/><sheet name="Company Holidays" sheetId="2" r:id="rId2"/></sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", content: styles },
    { name: "xl/worksheets/sheet1.xml", content: worksheet(recordRows, [8, 28, 34, 16, 16], ["A1:E1", "A2:E2", "A3:E3", "A4:E4", "A5:E5"], `A6:E${Math.max(6, recordRows.length)}`) },
    { name: "xl/worksheets/sheet2.xml", content: worksheet(holidayRows, [8, 24, 42], ["A1:C1", "A2:C2", "A3:C3", "A4:C4", "A5:C5"], `A6:C${Math.max(6, holidayRows.length)}`) },
  ];
  const filename = `attendance-${month}${staffId ? "-staff" : ""}.xlsx`;
  return new NextResponse(new Uint8Array(createZip(files)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" } });
}
