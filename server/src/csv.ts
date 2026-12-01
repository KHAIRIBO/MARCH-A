export type CsvRecord = Record<string, string>;

function parseCsvRows(text: string): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let quoteClosed = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        quoteClosed = true;
      } else {
        field += character;
      }
    } else if (quoteClosed) {
      if (character !== "," && character !== "\r" && character !== "\n") {
        throw new Error("CSV contains unexpected characters after a quoted field.");
      }
      if (character === ",") {
        row.push(field);
        field = "";
        quoteClosed = false;
      } else {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        quoteClosed = false;
        if (character === "\r" && input[index + 1] === "\n") index += 1;
      }
    } else if (character === '"') {
      if (field.length > 0) throw new Error("CSV contains a quote inside an unquoted field.");
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\r" || character === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      if (character === "\r" && input[index + 1] === "\n") index += 1;
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  if (field.length > 0 || row.length > 0 || quoteClosed) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function parseCsvRecords(text: string, expectedHeaders: string[], fileName = "CSV"): CsvRecord[] {
  const [headers, ...rows] = parseCsvRows(text);
  if (!headers || headers.join("\u0000") !== expectedHeaders.join("\u0000")) {
    throw new Error(`${fileName} must contain these columns in order: ${expectedHeaders.join(", ")}.`);
  }
  return rows.map((row, index) => {
    if (row.length !== headers.length) {
      throw new Error(`${fileName} row ${index + 2} has ${row.length} columns; expected ${headers.length}.`);
    }
    return Object.fromEntries(headers.map((header, column) => [header, row[column]]));
  });
}
