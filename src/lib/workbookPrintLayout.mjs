export function configureWorkbookPrintLayout(worksheet, options = {}) {
  const orientation = options.orientation === "landscape" ? "landscape" : "portrait";
  const fitToHeight = Number.isInteger(options.fitToHeight) && options.fitToHeight >= 0 ? options.fitToHeight : 1;
  if (!worksheet) throw new Error("A worksheet is required to configure its print layout.");
  const lastRow = Math.max(1, Number(worksheet.rowCount) || 1);
  const lastColumnNumber = Math.max(1, Number(worksheet.columnCount) || 1);
  const lastColumn = worksheet.getColumn(lastColumnNumber).letter;
  const printArea = "A1:" + lastColumn + lastRow;
  worksheet.pageSetup = {
    ...worksheet.pageSetup,
    paperSize: 9,
    orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight,
    printArea,
    margins: {
      left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2,
      ...(worksheet.pageSetup?.margins || {}),
    },
  };
  return printArea;
}
