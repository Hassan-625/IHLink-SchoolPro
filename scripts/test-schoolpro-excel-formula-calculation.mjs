import assert from "node:assert/strict";
import { calculateWorkbookFormulas, unsupportedWorkbookFormula } from "../src/lib/excelFormulaCalculation.mjs";

function makeWorkbook(rows, name = "Result") {
  const cells = new Map();
  const columnName = (number) => {
    let value = number;
    let label = "";
    while (value > 0) {
      const remainder = (value - 1) % 26;
      label = String.fromCharCode(65 + remainder) + label;
      value = Math.floor((value - 1) / 26);
    }
    return label;
  };
  const getCell = (rowOrAddress, column) => {
    const address = typeof rowOrAddress === "string"
      ? rowOrAddress.replace(/\$/g, "").toUpperCase()
      : columnName(column) + rowOrAddress;
    if (!cells.has(address)) {
      const cell = {
        address,
        value: null,
        get formula() {
          return this.value && typeof this.value === "object" ? this.value.formula || null : null;
        },
        get result() {
          return this.value && typeof this.value === "object" ? this.value.result : undefined;
        },
      };
      cells.set(address, cell);
    }
    return cells.get(address);
  };
  rows.forEach((row, rowIndex) => row.forEach((value, columnIndex) => {
    if (value !== undefined) getCell(rowIndex + 1, columnIndex + 1).value = value;
  }));
  const maxRow = rows.length;
  const maxColumn = Math.max(...rows.map(row => row.length));
  const sheet = {
    name,
    getCell,
    eachRow(callback) {
      for (let rowIndex = 1; rowIndex <= maxRow; rowIndex += 1) {
        callback({
          eachCell(cellCallback) {
            for (let columnIndex = 1; columnIndex <= maxColumn; columnIndex += 1) {
              const cell = getCell(rowIndex, columnIndex);
              if (cell.value !== null && cell.value !== undefined) cellCallback(cell);
            }
          },
        });
      }
    },
  };
  return { worksheets: [sheet], calcProperties: {}, sheet };
}

const workbook = makeWorkbook([
  [10, 20, { formula: "SUM(A1:B1)", result: 0 }],
  [{ formula: "C1*2", result: 0 }, { formula: "IF(A2>=60,\"PASS\",\"FAIL\")", result: "stale" }],
  [{ formula: "AVERAGE(A1:B1)", result: 0 }],
]);
const summary = calculateWorkbookFormulas(workbook);
assert.equal(summary.formulaCount, 4);
assert.equal(workbook.sheet.getCell("C1").result, 30);
assert.equal(workbook.sheet.getCell("A2").result, 60);
assert.equal(workbook.sheet.getCell("B2").result, "PASS");
assert.equal(workbook.sheet.getCell("A3").result, 15);
const dateWorkbook = makeWorkbook([
  [new Date(Date.UTC(2026, 0, 1)), { formula: "A1+1", result: 0 }],
]);
calculateWorkbookFormulas(dateWorkbook);
const excelDateSerial = Date.UTC(2026, 0, 1) / 86400000 + 25569;
assert.equal(dateWorkbook.sheet.getCell("B1").result, excelDateSerial + 1);
assert.equal(workbook.calcProperties.calcMode, "auto");
assert.equal(workbook.calcProperties.fullCalcOnLoad, true);
assert.equal(unsupportedWorkbookFormula("SUM(A1:B1)"), null);
assert.equal(unsupportedWorkbookFormula("SUM(Sheet2!A1:A3)"), null);
assert.match(unsupportedWorkbookFormula("TODAY()"), /not supported/);
assert.match(unsupportedWorkbookFormula("CUSTOM(A1)"), /not supported/);

const sharedFormula = makeWorkbook([[{ sharedFormula: "A1" }]]);
assert.throws(() => calculateWorkbookFormulas(sharedFormula), /Shared-formula cells are not supported/);

const arrayFormula = makeWorkbook([[{ formula: "SUM(A1:A2)", result: 0, shareType: "array" }]]);
assert.throws(() => calculateWorkbookFormulas(arrayFormula), /Array formulas are not supported/);

const circular = makeWorkbook([
  [{ formula: "B1+1", result: 0 }, { formula: "A1+1", result: 0 }],
]);
assert.throws(() => calculateWorkbookFormulas(circular), /Circular formula reference/);

const broken = makeWorkbook([
  [{ formula: "1/0", result: 0 }],
]);
assert.throws(() => calculateWorkbookFormulas(broken), /Formula calculation/);

const marks = makeWorkbook([
  [10, 20],
  [30, 40],
], "Continuous Assessment");
const summarySheet = makeWorkbook([[
  { formula: "SUM('Continuous Assessment'!A1:B2)", result: 0 },
  { formula: "'Continuous Assessment'!A2+'Continuous Assessment'!B1", result: 0 },
  { formula: "AVERAGE('Continuous Assessment'!A1:B2)", result: 0 },
]], "Summary");
const crossSheetWorkbook = {
  worksheets: [marks.sheet, summarySheet.sheet],
  calcProperties: {},
};
const crossSheetSummary = calculateWorkbookFormulas(crossSheetWorkbook);
assert.equal(crossSheetSummary.formulaCount, 3);
assert.equal(crossSheetSummary.calculationMode, "cross-sheet-dependency-graph");
assert.equal(summarySheet.sheet.getCell("A1").result, 100);
assert.equal(summarySheet.sheet.getCell("B1").result, 50);
assert.equal(summarySheet.sheet.getCell("C1").result, 25);

const formulaSource = makeWorkbook([[
  1, { formula: "A1+1", result: 0 },
]], "Source");
const formulaConsumer = makeWorkbook([[
  { formula: "Source!B1*2", result: 0 },
]], "Consumer");
const chainedWorkbook = { worksheets: [formulaSource.sheet, formulaConsumer.sheet], calcProperties: {} };
calculateWorkbookFormulas(chainedWorkbook);
assert.equal(formulaSource.sheet.getCell("B1").result, 2);
assert.equal(formulaConsumer.sheet.getCell("A1").result, 4);

const missingSheet = makeWorkbook([[
  { formula: "MissingSheet!A1+1", result: 0 },
]], "Summary");
assert.throws(() => calculateWorkbookFormulas(missingSheet), /references missing worksheet/);

const externalReference = makeWorkbook([[
  { formula: "'[Other.xlsx]Sheet1'!A1+1", result: 0 },
]], "Summary");
assert.throws(() => calculateWorkbookFormulas(externalReference), /external-workbook/);

console.log("PASS: same-sheet and cross-sheet cell/range dependencies, quoted worksheet names, formula chains, cached-result replacement, circular-reference rejection and calculation metadata.");
