(trace) @support.constant.log-level.trace.sofistik-output
(error) @invalid.illegal.sofistik-output
(warn) @invalid.deprecated.sofistik-output
(info) @support.constant.log-level.info.sofistik-output
(debug) @support.constant.log-level.debug.sofistik-output
(year_month_day) @constant.other.date.sofistik-output
(time) @constant.other.time.sofistik-output
(number) @constant.numeric.sofistik-output
(unit) @keyword.other.unit.sofistik-output
(footnote) @constant.character.footnote.sofistik-output
(string_literal) @string.quoted.sofistik-output
(constant) @constant.language.sofistik-output

; Report and calculation headers.
(program_marker) @keyword.control.sofistik-output
((program_marker) . (word) @support.class.sofistik-output
  (#match? @support.class.sofistik-output "^[A-Za-z][A-Za-z0-9_]{1,15}$")
  (#not-match? @support.class.sofistik-output "^(?:Calculation|Berechnung)$"))
((version) . (word) @support.class.sofistik-output . ["-" "*"]
  (#match? @support.class.sofistik-output "^[A-Z][A-Z0-9_]{1,15}$"))
((program_banner) @support.class.sofistik-output
  (#set! adjust.startAndEndAroundFirstMatchOf "^[A-Z][A-Z0-9_]+"))
((program_banner) @constant.other.version.sofistik-output
  (#set! adjust.startAndEndAroundFirstMatchOf "[0-9]{4}-[0-9.]+$"))
(version) @constant.other.version.sofistik-output
(page_label) @keyword.other.page.sofistik-output
(page_number) @constant.numeric.page-number.sofistik-output
((table_header) @entity.name.section.sofistik-output
  (#is? test.firstTextOnRow))
((line . (word) @keyword.other.status.sofistik-output . (number) . (word))
  (#any-of? @keyword.other.status.sofistik-output "Iteration" "Workspace"))
((report_file) @string.unquoted.filename.sofistik-output
  (#set! adjust.startAfterFirstMatchOf "^(?:Output on file|Project data base)\\s+"))

((string_literal) @punctuation.definition.string.begin.sofistik-output
  (#set! adjust.startAndEndAroundFirstMatchOf "^[\"'`]"))
((string_literal) @punctuation.definition.string.end.sofistik-output
  (#set! adjust.startAndEndAroundFirstMatchOf "[\"'`]$"))
