const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const VARIANTS = [
  {
    scopeName: "source.log",
    fileName: "output.log",
    text: "2026-08-03 09:14:02 INFO service started\n",
    position: [0, 22],
    capture: "keyword.other.log.log-info",
    injectionNames: ["log"],
  },
  {
    scopeName: "text.junit-test-report",
    fileName: "report.txt",
    text: "Testsuite: com.example.Sample\nTestcase: passes took 0.12 sec\nERROR failed\n",
    position: [0, 2],
    capture: "entity.name.type.testsuite.junit-test-report",
    injectionNames: ["junit-report"],
  },
  {
    scopeName: "text.log.latex",
    fileName: "document.log",
    text: "This is pdfTeX, Version 3.141592653\nOverfull box\n",
    position: [1, 2],
    capture: "keyword.control.hyphenation.log.latex",
    injectionNames: ["latex-log"],
  },
  {
    scopeName: "text.python.traceback",
    fileName: "failure.pytb",
    text: 'Traceback (most recent call last):\n  File "app.py", line 7\nValueError: bad value\n',
    position: [0, 2],
    capture: "keyword.control.exception.python-traceback",
    injectionNames: ["python-traceback", "pytb"],
  },
  {
    scopeName: "text.sofistik-output",
    fileName: "analysis.erg",
    text: "ERROR calculation failed\n",
    position: [0, 2],
    capture: "invalid.illegal.sofistik-output",
    injectionNames: ["sofistik-output"],
  },
];

describe("Log Tree-sitter grammar family", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-log");
  });

  it("selects the grammar and preserves log-filter severity scopes", async () => {
    const editor = await lumine.workspace.open(
      path.join(__dirname, "../../spec/fixtures", "sample.log"),
    );
    const languageMode = editor.getBuffer().getLanguageMode();
    await languageMode.ready;

    assert.equal(editor.getGrammar().scopeName, "source.log");
    assert.equal(
      editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent).hasError,
      false,
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, 25])
        .getScopesArray()
        .includes("keyword.other.log.log-info"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([4, 25])
        .getScopesArray()
        .includes("keyword.other.log.log-warning"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([5, 25])
        .getScopesArray()
        .includes("keyword.other.log.log-error"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, 2])
        .getScopesArray()
        .includes("constant.other.date.log"),
    );
  });

  it("highlights Chromium log headers without absorbing the severity", async () => {
    const editor = await lumine.workspace.open("chromium.log");
    const headers = [
      ["[0620/092918.288:ERROR:sample.cc(108)] Failed (0x2)", "ERROR", "error"],
      ["[0620/092918.288:FATAL:sample.cc:108] Failed", "FATAL", "error"],
      ["[gpu:1234:5678:0620/092918.288123:888:ERROR:sample.cc:108] Failed", "ERROR", "error"],
      ["[0620/092918.288123:VERBOSE1:sample.cc:108] Started", "VERBOSE1", "verbose"],
    ];
    editor.setText([...headers.map(([line]) => line), "RROR is ordinary text", ""].join("\n"));
    await editor.languageMode.ready;

    const scopesAt = (row, column) =>
      editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
    for (const [row, [line, level, scope]] of headers.entries()) {
      const start = line.indexOf(level);
      const time = line.indexOf("0620/");
      assert.ok(scopesAt(row, start).includes(`keyword.other.log.log-${scope}`));
      assert.ok(scopesAt(row, start + level.length - 1).includes(`keyword.other.log.log-${scope}`));
      assert.ok(scopesAt(row, time).includes("constant.other.timestamp.log"));
      assert.ok(
        scopesAt(row, line.indexOf(":", time) - 1).includes("constant.other.timestamp.log"),
      );
      assert.ok(!scopesAt(row, time).includes("constant.numeric.log"));
      assert.ok(scopesAt(row, line.indexOf("sample.cc")).includes("string.unquoted.filename.log"));
      assert.ok(scopesAt(row, line.indexOf("108")).includes("constant.numeric.line-number.log"));
    }
    const hexadecimal = headers[0][0].indexOf("0x2");
    assert.ok(scopesAt(0, hexadecimal).includes("constant.numeric.log"));
    assert.ok(!scopesAt(0, hexadecimal).includes("constant.numeric.line-number.log"));
    assert.ok(!scopesAt(headers.length, 0).includes("keyword.other.log.log-error"));
  });

  it("keeps generic severities separate from numeric and hexadecimal text", async () => {
    const lines = [
      "42:ERROR connection lost",
      "abc:DEBUG connecting",
      "a:FATAL stopped",
      "man-db:amd64",
      "A::F",
    ];
    const editor = await lumine.workspace.open("generic-severity.log");
    editor.setText(lines.join("\n"));
    await editor.languageMode.ready;

    const scopes = (row, text) =>
      editor.scopeDescriptorForBufferPosition([row, lines[row].indexOf(text)]).getScopesArray();
    assert.ok(scopes(0, "ERROR").includes("keyword.other.log.log-error"));
    assert.ok(scopes(1, "DEBUG").includes("keyword.other.log.log-debug"));
    assert.ok(scopes(2, "FATAL").includes("keyword.other.log.log-error"));
    assert.ok(!scopes(3, "db").includes("constant.numeric.log"));
    assert.ok(scopes(4, "A::F").includes("constant.numeric.log"));
  });

  it("keeps signed SOFiSTiK results, labels and units separate in fixed-width tables", async () => {
    const lines = [
      "Shrinkage Values *10^-6",
      "Grp Mat h-0 ts t-eff ϕ-eff ε-cs",
      "[mm] [d] t[d] RH[%] T[°C] [kN/m²] [N/mm^2] [Ec/Ecm]",
      "1 2 75.0 3 - - -156. -77.6 +156. 156.",
      "-.25 +.5 1.25E+03 -2.D-04 3.00-4.00 1.05¹",
      "DEBUG [warn] ERROR 12/26/26",
    ];
    const editor = await lumine.workspace.open("results.lst");
    editor.setText(lines.join("\r\n"));
    await editor.whenGrammarSettled();
    assert.equal(editor.getGrammar().scopeName, "text.sofistik-output");
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);

    const scopesAt = (row, column) =>
      editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
    const checkTokens = (type, scope, expected) => {
      const nodes = root.descendantsOfType(type);
      assert.deepEqual(
        nodes.map((node) => node.text),
        expected,
      );
      for (const { startPosition, endPosition, text } of nodes) {
        for (let column = startPosition.column; column < endPosition.column; column++) {
          assert.ok(scopesAt(startPosition.row, column).includes(scope), text);
        }
      }
    };
    const numeric = "constant.numeric.sofistik-output";
    checkTokens("number", numeric, [
      "10^-6",
      "1",
      "2",
      "75.0",
      "3",
      "-156.",
      "-77.6",
      "+156.",
      "156.",
      "-.25",
      "+.5",
      "1.25E+03",
      "-2.D-04",
      "3.00",
      "-4.00",
      "1.05",
    ]);
    checkTokens("unit", "keyword.other.unit.sofistik-output", [
      "[mm]",
      "[d]",
      "[d]",
      "[%]",
      "[°C]",
      "[kN/m²]",
      "[N/mm^2]",
      "[Ec/Ecm]",
    ]);
    checkTokens("footnote", "constant.character.footnote.sofistik-output", ["¹"]);
    checkTokens("debug", "support.constant.log-level.debug.sofistik-output", ["DEBUG"]);
    checkTokens("year_month_day", "constant.other.date.sofistik-output", ["12/26/26"]);
    checkTokens("table_header", "entity.name.section.sofistik-output", [lines[1]]);
    assert.ok(!scopesAt(1, lines[1].indexOf("0")).includes(numeric));
    assert.ok(!scopesAt(3, lines[3].indexOf("-")).includes(numeric));
  });

  it("distinguishes SOFiSTiK page headers, calculation records and diagnostics", async () => {
    const lines = [
      "    CSM - Construction Stage Manager V 2026-8.0   12/26/26   Page:1217",
      "    Grp Mat h-0 ts CS CS",
      "    [mm] [d] [kN/(m²*K)] 35 36",
      "Page:",
      "123",
      "   *** Start: Program csm",
      "   SOFiSTiK 2026-8.0.1041   CSM - CONSTRUCTION STAGE MANAGER",
      "   Output on file [d] sample.plb",
      "   Project data base [c] sample.cdb  -  77. access",
      "   +++ warning no. 101",
      "   +++ Fehler Nr. 102",
      "   *** Stop : Program csm",
      "   1 +PROG ASE",
      "   Ordinary warning text",
    ];
    const editor = await lumine.workspace.open("report.prt");
    editor.setText(lines.join("\r\n"));
    await editor.whenGrammarSettled();
    assert.equal(editor.getGrammar().scopeName, "text.sofistik-output");
    const check = (row, value, name, expected = true) => {
      const start = lines[row].indexOf(value);
      assert.notEqual(start, -1);
      for (let column = start; column < start + value.length; column++) {
        const scopes = editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
        assert.equal(scopes.includes(name + ".sofistik-output"), expected, value + " " + name);
      }
    };
    check(0, "CSM", "support.class");
    check(0, "2026-8.0", "constant.other.version");
    check(0, "Page:", "keyword.other.page");
    check(0, "1217", "constant.numeric.page-number");
    check(1, "Grp Mat h-0 ts CS CS", "entity.name.section");
    check(2, "[kN/(m²*K)]", "keyword.other.unit");
    check(4, "123", "constant.numeric.page-number", false);
    check(5, "csm", "support.class");
    check(6, "CSM", "support.class");
    check(7, "[d] sample.plb", "string.unquoted.filename");
    check(7, "[d]", "keyword.other.unit", false);
    check(8, "[c] sample.cdb", "string.unquoted.filename");
    check(8, "77.", "constant.numeric");
    check(9, "+++ warning", "invalid.deprecated");
    check(10, "+++ Fehler", "invalid.illegal");
    check(11, "csm", "support.class");
    check(12, "ASE", "support.class");
    check(13, "warning", "invalid.deprecated", false);
  });

  it("keeps module banners and table labels separate from adjacent result cells", async () => {
    const labels = [
      "NODE     Act          LC Designation                      factor        UX",
      "Grp    TotLength   Max.Length    TotVolume      TotMass      Surface Designation",
      "Mat    TotArea     TotVolume     TotMass Designation",
      "SNo  TotLength TotArea TotVolume TotMass As-Flex. As-Shear Designation",
      "percentage  elements  *loadcases       total   iterations",
    ];
    const editor = await lumine.workspace.open("results.erg");
    const rows = [
      ...labels,
      "SOFiSTiK 2026-8.0.1041    TEMPLATE * GENERAL REMARKS",
      "SOFiSTiK 2026-8.0.1041    AQUA - GENERAL SECTIONS",
      "Iteration  1 Residual  0.1  energy  0.2",
      "Workspace  12 Megabyte",
      "NODE 15 0.1 0.2",
    ];
    editor.setText(rows.join("\n"));
    await editor.whenGrammarSettled();
    const scopes = (row, column) =>
      editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
    for (const [row, label] of labels.entries()) {
      assert.ok(scopes(row, 0).includes("entity.name.section.sofistik-output"));
      assert.ok(scopes(row, label.length - 1).includes("entity.name.section.sofistik-output"));
    }
    assert.ok(scopes(5, rows[5].indexOf("TEMPLATE")).includes("support.class.sofistik-output"));
    assert.ok(scopes(6, rows[6].indexOf("AQUA")).includes("support.class.sofistik-output"));
    for (const row of [7, 8]) {
      assert.ok(scopes(row, 0).includes("keyword.other.status.sofistik-output"));
      assert.ok(scopes(row, rows[row].indexOf("1")).includes("constant.numeric.sofistik-output"));
    }
    assert.ok(!scopes(9, 0).includes("entity.name.section.sofistik-output"));
    assert.ok(scopes(9, 5).includes("constant.numeric.sofistik-output"));
    editor.destroy();
  });

  it("keeps initial SOFiSTiK table construction compact across the inline field limit", async () => {
    const editor = await lumine.workspace.open("initial.lst");
    try {
      await editor.whenGrammarSettled();
      const mode = editor.getBuffer().getLanguageMode();
      const parser = mode.getOrCreateParserForLanguage(mode.rootLanguageLayer.language);
      const count = 128;
      const row = "  64  3   75.0    3    -    -   -156. -77.6 -41.5 -35.7\n";
      let reductions = 0;
      // Tree-sitter reports a reduction for each internal node, including
      // hidden repetitions which are absent from the exposed syntax tree.
      parser.setLogger((message) => {
        if (message.startsWith("reduce ")) reductions++;
      });
      try {
        editor.setText(row.repeat(count));
        await editor.whenGrammarSettled();
      } finally {
        parser.setLogger(null);
      }
      assert.ok(reductions > 0 && reductions < count * 4, reductions + " reductions");
      assert.equal(
        mode.rootLanguageLayer.tree.rootNode.descendantsOfType("number").length,
        count * 8,
      );

      const widths = [15, 16, 17, 24, 25, 64];
      editor.setText(widths.map((width) => "1 ".repeat(width - 1) + "-156.[mm]").join("\r\n"));
      await editor.whenGrammarSettled();
      const root = mode.rootLanguageLayer.tree.rootNode;
      assert.equal(root.hasError, false);
      const lines = root.descendantsOfType("line");
      assert.equal(lines.length, widths.length);
      for (const [index, line] of lines.entries()) {
        const numbers = line.descendantsOfType("number");
        assert.equal(numbers.length, widths[index]);
        assert.equal(numbers.at(-1).text, "-156.");
        assert.equal(line.lastNamedChild.text, "[mm]");
      }
    } finally {
      editor.destroy();
    }
  });

  it("reuses unchanged SOFiSTiK table rows after a cell edit", async () => {
    const editor = await lumine.workspace.open("large.lst");
    const rows = 2048;
    const row = "  64  3  75.0  3  -  -  -156. -77.6 -41.5 -35.7".repeat(3);
    editor.setText((row + "\r\n").repeat(rows) + "Page:42");
    await editor.whenGrammarSettled();
    const mode = editor.getBuffer().getLanguageMode();
    const parser = mode.getOrCreateParserForLanguage(mode.rootLanguageLayer.language);
    let steps = 0;
    const column = row.indexOf("156.");
    parser.setLogger((message) => {
      if (message.startsWith("process ")) steps++;
    });
    try {
      editor.setTextInBufferRange(
        [
          [rows - 3, column],
          [rows - 3, column + 1],
        ],
        "2",
      );
      await editor.whenGrammarSettled();
    } finally {
      parser.setLogger(null);
    }
    assert.ok(steps > 0 && steps < rows / 2, steps + " parser steps for " + rows + " rows");
    assert.equal(mode.rootLanguageLayer.tree.rootNode.hasError, false);
    assert.equal(
      editor.getSyntaxNodeAtBufferPosition([rows - 3, column], (node) => node.type === "number")
        .text,
      "-256.",
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([rows, 5])
        .getScopesArray()
        .includes("constant.numeric.page-number.sofistik-output"),
    );
    editor.destroy();
  });

  it("preserves the short debug tag in generic logs", async () => {
    const editor = await lumine.workspace.open("debug.log");
    editor.setText("[d] connection opened");
    await editor.whenGrammarSettled();
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, 1])
        .getScopesArray()
        .includes("keyword.other.log.log-debug"),
    );
  });

  it("keeps TeX quotes line-bound and highlights LaTeX log records", async () => {
    const editor = await lumine.workspace.open("latex-regression.log");
    const lines = [
      "This is pdfTeX, Version 3.141592653-2.6-1.40.27 (MiKTeX 25.4) 8 JAN 2026 20:49",
      "(C:\\Users\\Ada\\AppData\\Local\\Programs\\MiKTeX\\tex/latex/tools/tabularx.sty",
      "Package: tabularx 2023/12/11 v2.12a `tabularx' package",
      "\\l__siunitx_number_round_precision_int=\\count385",
      "LaTeX Font Info:    External font `lmex10' loaded for size",
      "(Font)              <12> on input line 330.",
      "LaTeX Info: Redefining \\GenericWarning on input line 433.",
      "Package foo Warning: Something happened.",
      "\\GenericWarning: remains a control sequence.",
      "! LaTeX Error: File `missing.sty' not found.",
      "\\GenericError: remains a control sequence.",
      "Overfull \\hbox (1.0pt too wide) in paragraph at lines 10--12",
      "Output written on main.pdf (1 page, 1234 bytes).",
      "Package xcolor Info: Model `cmy' substituted by `cmy0' on input line 1349.",
      '(minitoc)             "mtcoffset" as "-1.15em" on input line 552.',
      "Package example Info: Values 'first' and 'second' were selected.",
      " *geometry* driver: auto-detecting",
      " * driver: pdftex",
      " * layout: <same size as paper>",
      " * h-part:(L,W,R)=(71.13188pt, 455.24411pt, 71.13188pt)",
      " * \\paperwidth=597.50787pt",
      " * \\skip\\footins=12.0pt plus 4.0pt minus 4.0pt",
      " * \\@twocolumnfalse",
      "",
    ];
    editor.setText(lines.join("\n"));
    lumine.grammars.autoAssignLanguageMode(editor.getBuffer());
    const languageMode = editor.getBuffer().getLanguageMode();
    await languageMode.ready;

    const scopesFor = (row, needle, offset = 0) => {
      const column = lines[row].indexOf(needle);
      assert.notEqual(column, -1);
      return editor.scopeDescriptorForBufferPosition([row, column + offset]).getScopesArray();
    };

    assert.equal(editor.getGrammar().scopeName, "text.log.latex");
    assert.equal(
      editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent).hasError,
      false,
    );
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => node.parent == null);
    assert.deepEqual(root.descendantsOfType("string_literal"), []);

    assert.ok(scopesFor(0, "3.141").includes("constant.other.version.log.latex"));
    assert.ok(scopesFor(0, "8 JAN 2026").includes("constant.other.date.log.latex"));
    assert.ok(scopesFor(0, "20:49").includes("constant.other.time.log.latex"));
    assert.ok(scopesFor(1, "C:\\Users").includes("string.unquoted.path.log.latex"));
    assert.ok(scopesFor(2, "Package:").includes("keyword.other.label.log.latex"));
    assert.ok(scopesFor(2, "2023/12/11").includes("constant.other.date.log.latex"));
    assert.ok(scopesFor(2, "v2.12a").includes("constant.other.version.log.latex"));
    assert.ok(scopesFor(2, "tabularx'", 2).includes("string.quoted.single.log.latex"));
    assert.ok(scopesFor(3, "precision").includes("variable.other.control-sequence.log.latex"));
    assert.ok(scopesFor(3, "=").includes("keyword.operator.assignment.log.latex"));
    assert.ok(scopesFor(3, "\\count").includes("support.type.register.log.latex"));
    assert.ok(scopesFor(3, "385").includes("constant.numeric.register.log.latex"));
    assert.ok(!scopesFor(3, "precision").includes("string.quoted.single.log.latex"));
    assert.ok(scopesFor(4, "LaTeX Font").includes("support.type.log.latex"));
    assert.ok(scopesFor(4, "Info").includes("comment.block.documentation.log.latex"));
    assert.ok(scopesFor(4, "lmex10").includes("string.quoted.single.log.latex"));
    assert.ok(scopesFor(5, "12").includes("constant.numeric.font-size.log.latex"));
    assert.ok(scopesFor(5, "330").includes("constant.numeric.line-number.log.latex"));
    assert.ok(!scopesFor(5, "Font").includes("string.quoted.single.log.latex"));
    assert.ok(scopesFor(6, "\\GenericWarning").includes("support.function.log.latex"));
    assert.ok(scopesFor(7, "Warning").includes("invalid.deprecated.log.latex"));
    assert.ok(!scopesFor(8, "GenericWarning").includes("invalid.deprecated.log.latex"));
    assert.ok(scopesFor(9, "!").includes("invalid.illegal.log.latex"));
    assert.ok(scopesFor(9, "Error").includes("invalid.illegal.log.latex"));
    assert.ok(!scopesFor(10, "GenericError").includes("invalid.illegal.log.latex"));
    assert.ok(scopesFor(11, "Overfull").includes("keyword.control.hyphenation.log.latex"));
    assert.ok(scopesFor(12, "Output written on").includes("keyword.other.summary.log.latex"));
    assert.ok(scopesFor(13, "cmy").includes("string.quoted.single.log.latex"));
    assert.ok(scopesFor(13, "cmy0").includes("string.quoted.single.log.latex"));
    assert.ok(scopesFor(14, "mtcoffset").includes("string.quoted.double.log.latex"));
    assert.ok(scopesFor(14, "-1.15em").includes("string.quoted.double.log.latex"));
    assert.ok(scopesFor(15, "first").includes("string.quoted.single.log.latex"));
    assert.ok(scopesFor(15, "second").includes("string.quoted.single.log.latex"));
    assert.ok(scopesFor(16, "*geometry*").includes("keyword.other.package.log.latex"));
    assert.ok(scopesFor(16, "driver").includes("variable.other.key.geometry.log.latex"));
    assert.ok(scopesFor(16, "auto-detecting").includes("string.unquoted.value.geometry.log.latex"));
    assert.ok(scopesFor(17, "*").includes("punctuation.definition.list.begin.log.latex"));
    assert.ok(scopesFor(17, "driver").includes("variable.other.key.geometry.log.latex"));
    assert.ok(scopesFor(17, ":").includes("punctuation.separator.key-value.geometry.log.latex"));
    assert.ok(scopesFor(17, "pdftex").includes("string.unquoted.value.geometry.log.latex"));
    assert.ok(scopesFor(18, "same size").includes("string.quoted.other.log.latex"));
    for (const value of ["71.13188pt", "455.24411pt"]) {
      assert.ok(scopesFor(19, value).includes("constant.numeric.dimension.log.latex"));
    }
    assert.ok(scopesFor(20, "paperwidth").includes("variable.other.control-sequence.log.latex"));
    assert.ok(scopesFor(20, "=").includes("keyword.operator.assignment.log.latex"));
    assert.ok(scopesFor(20, "597.50787pt").includes("constant.numeric.dimension.log.latex"));
    assert.ok(scopesFor(21, "footins").includes("variable.other.control-sequence.log.latex"));
    for (const value of ["12.0pt", "4.0pt"]) {
      assert.ok(scopesFor(21, value).includes("constant.numeric.dimension.log.latex"));
    }
    assert.ok(scopesFor(22, "@twocolumnfalse").includes("support.function.log.latex"));
  });

  it("claims log and syslog files and disables soft wrap", () => {
    assert.equal(lumine.grammars.selectGrammar("output.log", "").scopeName, "source.log");
    assert.equal(lumine.grammars.selectGrammar("messages.syslog", "").scopeName, "source.log");
    assert.equal(lumine.config.get("editor.softWrap", { scope: [".source.log"] }), false);
  });

  it("keeps LaTeX line scopes and TODO injection across an incremental Enter", async (t) => {
    await lumine.packages.activatePackage("language-todo");
    const editor = await lumine.workspace.open("latex-boundaries.log");
    editor.setGrammar(lumine.grammars.grammarForScopeName("text.log.latex"));
    editor.setText(
      "This is pdfTeX, Version 3.141592653\n" +
        "alpha\n".repeat(600) +
        "Overfull box\nTODO retained\n",
    );
    try {
      await editor.whenGrammarSettled();
      const mode = editor.getBuffer().getLanguageMode();
      assert.notEqual(mode.rootLanguageLayer.queries.parseBoundariesQuery, undefined);
      const calls = [];
      for (const method of ["parse", "parseAsync"]) {
        const original = mode[method].bind(mode);
        t.mock.method(mode, method, (language, oldTree, ranges, options) => {
          if (oldTree && language === mode.rootLanguageLayer.language) calls.push(ranges);
          return original(language, oldTree, ranges, options);
        });
      }
      editor.setTextInBufferRange(
        [
          [1, 2],
          [1, 2],
        ],
        "\n",
      );
      await editor.whenGrammarSettled();

      assert.ok(calls.length > 0);
      assert.ok(calls.at(-1).length > 1);
      const root = mode.rootLanguageLayer.tree.rootNode;
      assert.equal(root.hasError, false);
      assert.equal(root.descendantsOfType("paragraph").length, 1);
      assert.equal(root.descendantsOfType("line").length, 604);
      for (const [row, text] of [
        [1, "al"],
        [2, "pha"],
      ]) {
        assert.equal(
          editor.getSyntaxNodeAtBufferPosition([row, 0], (node) => node.type === "line").text,
          text,
        );
      }
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition([0, 24])
          .getScopesArray()
          .includes("constant.other.version.log.latex"),
      );
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition([602, 0])
          .getScopesArray()
          .includes("keyword.control.hyphenation.log.latex"),
      );
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition([603, 0])
          .getScopesArray()
          .includes("storage.type.class.todo"),
      );
    } finally {
      editor.destroy();
    }
  });

  it("registers an unambiguous injection name for every variant", () => {
    for (const { scopeName, injectionNames } of VARIANTS) {
      const grammar = lumine.grammars.grammarForScopeName(scopeName);
      assert.deepEqual(grammar.injectionNames, injectionNames);
      for (const name of injectionNames) {
        assert.equal(lumine.grammars.treeSitterGrammarForLanguageString(name), grammar);
      }
    }
  });

  it("hosts TODO highlighting on both token and line parsers", async () => {
    await lumine.packages.activatePackage("language-todo");
    const cases = [
      {
        fileName: "tasks.log",
        text: "TODO repair this step\n",
        position: [0, 0],
      },
      {
        fileName: "latex-tasks.log",
        text: "This is pdfTeX, Version 3.141592653\nTODO repair this document\n",
        position: [1, 0],
      },
    ];

    for (const { fileName, text, position } of cases) {
      const editor = await lumine.workspace.open(fileName);
      editor.setText(text);
      lumine.grammars.autoAssignLanguageMode(editor.getBuffer());
      await editor.languageMode.ready;
      await conditionPromise(() =>
        editor
          .scopeDescriptorForBufferPosition(position)
          .getScopesArray()
          .includes("storage.type.class.todo"),
      );

      assert.ok(
        editor
          .scopeDescriptorForBufferPosition(position)
          .getScopesArray()
          .includes("storage.type.class.todo"),
      );
    }
  });

  for (const variant of VARIANTS) {
    it(`selects and highlights ${variant.scopeName}`, async () => {
      const editor = await lumine.workspace.open(variant.fileName);
      editor.setText(variant.text);
      lumine.grammars.autoAssignLanguageMode(editor.getBuffer());
      const languageMode = editor.getBuffer().getLanguageMode();
      await languageMode.ready;

      assert.equal(editor.getGrammar().scopeName, variant.scopeName);
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition(variant.position)
          .getScopesArray()
          .includes(variant.capture),
      );
    });
  }

  it("highlights every semantic leaf exposed by the shared log parser", async () => {
    const tokens = [
      { text: "TRACE", name: "trace" },
      { text: "DEBUG", name: "debug" },
      { text: "INFO", name: "info" },
      { text: "WARN", name: "warn" },
      { text: "ERROR", name: "error" },
      { text: "2026-09-26", name: "date" },
      { text: "12:34:56", name: "time" },
      { text: "true", name: "constant" },
      { text: "42", name: "number" },
      { text: '"double"', name: "string", quoted: true },
      { text: "'single'", name: "string", quoted: true },
      { text: "`raw`", name: "string", quoted: true },
    ];
    const variants = [
      {
        scopeName: "source.log",
        fileName: "semantic.log",
        prefix: [],
        scopes: {
          trace: "keyword.other.log.log-verbose",
          debug: "keyword.other.log.log-debug",
          info: "keyword.other.log.log-info",
          warn: "keyword.other.log.log-warning",
          error: "keyword.other.log.log-error",
          date: "constant.other.date.log",
          time: "constant.other.time.log",
          constant: "constant.language.log",
          number: "constant.numeric.log",
          string: "string.quoted.log",
          stringBegin: "punctuation.definition.string.begin.log",
          stringEnd: "punctuation.definition.string.end.log",
        },
      },
      {
        scopeName: "text.junit-test-report",
        fileName: "semantic.txt",
        prefix: ["Testsuite: semantic"],
        suffix: "junit-test-report",
      },
      {
        scopeName: "text.python.traceback",
        fileName: "semantic.pytb",
        prefix: ["Traceback (most recent call last):"],
        suffix: "python-traceback",
      },
      {
        scopeName: "text.sofistik-output",
        fileName: "semantic.erg",
        prefix: [],
        suffix: "sofistik-output",
      },
    ];

    for (const variant of variants) {
      const suffix = variant.suffix;
      const scopes = variant.scopes ?? {
        trace: `support.constant.log-level.trace.${suffix}`,
        debug: `support.constant.log-level.debug.${suffix}`,
        info: `support.constant.log-level.info.${suffix}`,
        warn: `invalid.deprecated.${suffix}`,
        error: `invalid.illegal.${suffix}`,
        date: `constant.other.date.${suffix}`,
        time: `constant.other.time.${suffix}`,
        constant: `constant.language.${suffix}`,
        number: `constant.numeric.${suffix}`,
        string: `string.quoted.${suffix}`,
        stringBegin: `punctuation.definition.string.begin.${suffix}`,
        stringEnd: `punctuation.definition.string.end.${suffix}`,
      };
      const lines = [...variant.prefix, ...tokens.map(({ text }) => text)];
      const editor = await lumine.workspace.open(variant.fileName);
      editor.setText(`${lines.join("\n")}\n`);
      lumine.grammars.autoAssignLanguageMode(editor.getBuffer());
      const languageMode = editor.getBuffer().getLanguageMode();
      await languageMode.ready;

      assert.equal(editor.getGrammar().scopeName, variant.scopeName);
      assert.equal(
        editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent).hasError,
        false,
      );
      for (let index = 0; index < tokens.length; index++) {
        const token = tokens[index];
        const row = variant.prefix.length + index;
        const interiorColumn = token.quoted ? 1 : 0;
        assert.ok(
          editor
            .scopeDescriptorForBufferPosition([row, interiorColumn])
            .getScopesArray()
            .includes(scopes[token.name]),
        );
        if (token.quoted) {
          assert.ok(
            editor
              .scopeDescriptorForBufferPosition([row, 0])
              .getScopesArray()
              .includes(scopes.stringBegin),
          );
          assert.ok(
            editor
              .scopeDescriptorForBufferPosition([row, token.text.length - 1])
              .getScopesArray()
              .includes(scopes.stringEnd),
          );
        }
      }
    }
  });

  it("compiles every highlights query with the intended parser assets", async () => {
    const grammars = VARIANTS.map(({ scopeName }) =>
      lumine.grammars.grammarForScopeName(scopeName),
    );
    const dedicated = {
      "text.log.latex": "plain-text.wasm",
      "text.sofistik-output": "sofistik-output.wasm",
    };
    for (const grammar of grammars) {
      const asset = dedicated[grammar.scopeName] ?? "log.wasm";
      assert.equal(
        fs.realpathSync(grammar.treeSitterGrammarPath),
        fs.realpathSync(path.join(__dirname, "../..", "grammars", asset)),
      );
      assert.ok(await grammar.getQuery("highlightsQuery"));
    }
    const latex = grammars.find((grammar) => grammar.scopeName === "text.log.latex");
    assert.ok(await latex.getQuery("parseBoundariesQuery"));
  });
});
