import { Parser, SUPPORTED_FORMULAS } from "hot-formula-parser";

const MAX_FORMULA_CELLS = 10000;
const MAX_FORMULA_EVALUATIONS = 50000;
const MAX_RANGE_CELLS = 25000;
const EXCEL_ERROR = /^#(?:REF!|NAME\\?|VALUE!|DIV\\/0!|N\\/A|NUM!|NULL!|CIRCULAR!)/i;
const SUPPORTED_FUNCTIONS = new Set(SUPPORTED_FORMULAS.map((name) => String(name).toUpperCase()));
const UNSUPPORTED_FUNCTIONS = new Set([
  "DATE", "DATEVALUE", "TIME", "TIMEVALUE", "NOW", "TODAY", "RAND", "RANDBETWEEN",
  "YEAR", "MONTH", "DAY", "HOUR", "MINUTE", "SECOND", "EDATE", "EOMONTH",
  "NETWORKDAYS", "NETWORKDAYS.INTL", "WORKDAY", "WORKDAY.INTL", "WEEKDAY", "WEEKNUM",
  "DAYS", "DATEDIF", "OFFSET", "INDIRECT",
]);

export function unsupportedWorkbookFormula(formula) {
  const expression = String(formula).replace(/"(?:[^"]|"")*"/g, "");
  if (/#REF!|_xlfn\\.|_xlws\\.|\\[[^\\]]+\\.(?:xlsx|xlsm|xlsb|xls)\\]/i.test(expression)) {
    return "broken, external-workbook or unsupported Excel function reference";
  }
  if (/\\[[^\\]]+\\]/.test(expression)) return "structured table references are not supported";
  const functions = [...expression.matchAll(/([A-Z][A-Z0-9_.]*)\\s*\\(/gi)].map((match) => match[1].toUpperCase());
  const unsupported = [...new Set(functions.filter((name) => UNSUPPORTED_FUNCTIONS.has(name) || !SUPPORTED_FUNCTIONS.has(name)))];
  return unsupported.length ? "formula function(s) not supported for verified calculation: " + unsupported.join(", ") : null;
}

function cellScalar(cell) {
  const value = cell?.value;
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(), value.getUTCHours(), value.getUTCMinutes(), value.getUTCSeconds(), value.getUTCMilliseconds()) / 86400000 + 25569;
  if (typeof value === "object") {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text || "").join("");
    if (typeof value.text === "string") return value.text;
    if (value.error) return value.error;
    if (Object.prototype.hasOwnProperty.call(value, "result")) return value.result;
    if (Object.prototype.hasOwnProperty.call(value, "formula")) return null;
  }
  return value;
}

function columnNumber(label) {
  let result = 0;
  for (const character of label.toUpperCase()) result = result * 26 + character.charCodeAt(0) - 64;
  return result;
}

function findWorksheet(workbook, name) {
  const normalized = String(name).replace(/''/g, "'").toLocaleLowerCase();
  return workbook.worksheets.find((candidate) => String(candidate.name).toLocaleLowerCase() === normalized) || null;
}

function rewriteCrossSheetReferences(formula, workbook, readCell, formulaSheet, formulaAddress) {
  const variables = new Map();
  let variableIndex = 0;
  const sheetToken = "(?:'((?:[^']|'')+)'|([A-Za-z0-9_.]+))";
  const cellToken = "\\$?([A-Z]{1,3})\\$?([1-9][0-9]*)";
  const rangePattern = new RegExp(sheetToken + "!" + cellToken + ":" + cellToken, "gi");
  const cellPattern = new RegExp(sheetToken + "!" + cellToken, "gi");

  const segments = formula.split(/("(?:[^"]|"")*")/g);
  const rewritten = segments.map((segment, segmentIndex) => {
    if (segmentIndex % 2 === 1) return segment;
    let output = segment.replace(rangePattern, (match, quotedSheet, plainSheet, startColumn, startRow, endColumn, endRow) => {
      const sheetName = quotedSheet || plainSheet;
      const targetSheet = findWorksheet(workbook, sheetName);
      if (!targetSheet) throw new Error("Formula at " + formulaSheet.name + "!" + formulaAddress + " references missing worksheet '" + sheetName + "'.");
      const firstRow = Number(startRow);
      const lastRow = Number(endRow);
      const firstColumn = columnNumber(startColumn);
      const lastColumn = columnNumber(endColumn);
      const height = lastRow - firstRow + 1;
      const width = lastColumn - firstColumn + 1;
      if (height < 1 || width < 1 || firstRow > 1048576 || lastRow > 1048576
        || firstColumn > 16384 || lastColumn > 16384 || height * width > MAX_RANGE_CELLS) {
        throw new Error("Cross-worksheet range at " + formulaSheet.name + "!" + formulaAddress + " is reversed or exceeds the safe 25,000-cell calculation limit.");
      }
      const values = [];
      for (let row = firstRow; row <= lastRow; row += 1) {
        const valuesRow = [];
        for (let column = firstColumn; column <= lastColumn; column += 1) {
          valuesRow.push(readCell(targetSheet, targetSheet.getCell(row, column)));
        }
        values.push(valuesRow);
      }
      const variable = "SCHOOLPRO_CROSS_SHEET_REF_" + variableIndex++;
      variables.set(variable, values);
      return variable;
    });
    output = output.replace(cellPattern, (match, quotedSheet, plainSheet, column, row) => {
      const sheetName = quotedSheet || plainSheet;
      const targetSheet = findWorksheet(workbook, sheetName);
      if (!targetSheet) throw new Error("Formula at " + formulaSheet.name + "!" + formulaAddress + " references missing worksheet '" + sheetName + "'.");
      if (Number(row) > 1048576 || columnNumber(column) > 16384) {
        throw new Error("Cross-worksheet cell reference at " + formulaSheet.name + "!" + formulaAddress + " is outside Excel's worksheet limits.");
      }
      const variable = "SCHOOLPRO_CROSS_SHEET_REF_" + variableIndex++;
      variables.set(variable, readCell(targetSheet, targetSheet.getCell(column + row)));
      return variable;
    });
    return output;
  }).join("");

  const expressionWithoutStrings = rewritten.replace(/"(?:[^"]|"")*"/g, "");
  if (expressionWithoutStrings.includes("!") || /\\[[^\\]]+\\]/.test(expressionWithoutStrings)) {
    throw new Error("Unsupported cross-worksheet or external reference at " + formulaSheet.name + "!" + formulaAddress + ". Use a direct reference or a same-worksheet range; external workbook links are not recalculated.");
  }
  return { formula: rewritten, variables };
}

/**
 * Recalculate workbook formulas across worksheets using a deterministic
 * dependency graph. Direct cross-sheet cell references and ranges are resolved
 * against live cells, including formulas on the referenced worksheet.
 * Unsupported functions, external references, circular references and formula
 * errors fail closed rather than preserving stale cached values.
 */
export function calculateWorkbookFormulas(workbook) {
  if (!workbook || !Array.isArray(workbook.worksheets)) {
    throw new Error("The uploaded workbook could not be recalculated.");
  }

  let formulaCount = 0;
  let evaluationCount = 0;
  const calculatedSheets = [];
  const caches = new Map();
  const evaluating = new Set();

  const cacheFor = (sheet) => {
    if (!caches.has(sheet)) caches.set(sheet, new Map());
    return caches.get(sheet);
  };

  const readCell = (sheet, cell) => {
    if (!cell?.formula) return cellScalar(cell);
    return evaluateCell(sheet, cell);
  };

  const evaluateCell = (sheet, cell) => {
    const address = cell.address;
    const cache = cacheFor(sheet);
    if (cache.has(address)) return cache.get(address);
    const evaluationKey = String(sheet.name) + "!" + address;
    if (evaluating.has(evaluationKey)) {
      throw new Error("Circular formula reference detected at " + evaluationKey + ".");
    }
    evaluationCount += 1;
    if (evaluationCount > MAX_FORMULA_EVALUATIONS) {
      throw new Error("The workbook exceeded the safe formula evaluation limit.");
    }

    const formula = String(cell.formula || "").replace(/^=/, "");
    if (!formula.trim()) throw new Error("A formula cell is empty at " + evaluationKey + ".");
    if (formula.length > 8192) throw new Error("The formula at " + evaluationKey + " exceeds Excel's supported formula length.");
    const unsupportedReason = unsupportedWorkbookFormula(formula);
    if (unsupportedReason) throw new Error("Unsupported formula at " + evaluationKey + ": " + unsupportedReason + ".");

    evaluating.add(evaluationKey);
    let callbackError = null;
    const parser = new Parser();

    try {
      const rewritten = rewriteCrossSheetReferences(formula, workbook, readCell, sheet, address);
      parser.on("callVariable", (name, done) => {
        if (rewritten.variables.has(name)) done(rewritten.variables.get(name));
      });
      parser.on("callCellValue", (coordinate, done) => {
        try {
          const label = String(coordinate?.label || "").replace(/\\$/g, "");
          if (!/^[A-Z]{1,3}[1-9][0-9]*$/i.test(label)) {
            throw new Error("Unsupported cell reference in " + evaluationKey + ".");
          }
          done(readCell(sheet, sheet.getCell(label)));
        } catch (error) {
          callbackError = error;
          done("#VALUE!");
        }
      });

      parser.on("callRangeValue", (start, end, done) => {
        try {
          const startRow = Number(start?.row?.index);
          const endRow = Number(end?.row?.index);
          const startColumn = Number(start?.column?.index);
          const endColumn = Number(end?.column?.index);
          const height = endRow - startRow + 1;
          const width = endColumn - startColumn + 1;
          if (![startRow, endRow, startColumn, endColumn].every(Number.isInteger)
            || startRow < 0 || startColumn < 0 || height < 1 || width < 1
            || height * width > MAX_RANGE_CELLS) {
            throw new Error("An invalid or oversized cell range was used by " + evaluationKey + ".");
          }
          const values = [];
          for (let row = startRow; row <= endRow; row += 1) {
            const valuesRow = [];
            for (let column = startColumn; column <= endColumn; column += 1) {
              valuesRow.push(readCell(sheet, sheet.getCell(row + 1, column + 1)));
            }
            values.push(valuesRow);
          }
          done(values);
        } catch (error) {
          callbackError = error;
          done("#VALUE!");
        }
      });

      const parsed = parser.parse(rewritten.formula);
      if (callbackError) throw callbackError;
      if (parsed?.error) {
        throw new Error("Formula calculation failed at " + evaluationKey + " (" + parsed.error + "). Check the formula and its referenced cells.");
      }
      const result = parsed?.result;
      if (typeof result === "string" && EXCEL_ERROR.test(result)) {
        throw new Error("Formula calculation returned " + result + " at " + evaluationKey + ".");
      }
      if (typeof result === "number" && !Number.isFinite(result)) {
        throw new Error("Formula calculation returned a non-finite number at " + evaluationKey + ".");
      }
      if (result !== null && typeof result === "object") {
        throw new Error("Formula calculation returned a non-scalar result at " + evaluationKey + "; array/dynamic-array results are not supported.");
      }
      if (result === undefined) {
        throw new Error("Formula calculation returned no value at " + evaluationKey + ".");
      }
      cell.value = { formula, result };
      cache.set(address, result);
      return result;
    } finally {
      evaluating.delete(evaluationKey);
    }
  };

  for (const sheet of workbook.worksheets) {
    const formulas = [];
    sheet.eachRow((row) => row.eachCell((cell) => {
      if (cell.formula) {
        if (cell.value?.shareType === "array") {
          throw new Error("Array formulas are not supported for verified calculation (" + sheet.name + "!" + cell.address + "). Replace the array formula with ordinary cell formulas.");
        }
        formulas.push(cell);
      } else if (cell.value?.sharedFormula) {
        throw new Error("Shared-formula cells are not supported for verified calculation (" + sheet.name + "!" + cell.address + "). Save the workbook with individual formulas in each cell.");
      }
    }));

    formulaCount += formulas.length;
    if (formulaCount > MAX_FORMULA_CELLS) {
      throw new Error("This workbook contains too many formulas to calculate safely (maximum 10,000). Split the workbook or simplify its formula layout.");
    }
    for (const cell of formulas) evaluateCell(sheet, cell);
    if (formulas.length) calculatedSheets.push({ name: sheet.name, formulaCount: formulas.length });
  }

  if (workbook.calcProperties) {
    Object.assign(workbook.calcProperties, {
      calcMode: "auto",
      fullCalcOnLoad: true,
      forceFullCalc: true,
    });
  }

  return {
    formulaCount,
    evaluationCount,
    sheets: calculatedSheets,
    engine: "hot-formula-parser",
    engineVersion: "4.0.0",
    calculationMode: "cross-sheet-dependency-graph",
  };
}
