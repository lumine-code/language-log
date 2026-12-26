# language-log

Log, report, and traceback language support.

Log levels are marked with the `keyword.other.log.log-*` scopes, which the `log-filter` package uses to hide lines by severity.

## Features

- **Grammars**: provides Tree-sitter grammars for generic logs and specialized output formats.
- **Formats**: handles generic logs, Chromium logs, JUnit reports, LaTeX logs, Python tracebacks, and SOFiSTiK output.
- **SOFiSTiK output**: recognizes signed table values, bracketed units and footnotes in `.lst`, `.erg`, `.prt` and `.urs` reports.
- **Parser assets**: uses separate parsers for LaTeX and SOFiSTiK and shares [one log parser](https://github.com/lumine-code/tree-sitter-log) across the other formats.
- **Log levels**: colors verbose, info, debug, warning, and error lines apart from the rest.
- **Timestamps**: recognizes the timestamp of a line across the supported formats.
- **Soft wrap**: turns soft wrap off for log files, so one entry stays one line.

![Log syntax highlighting at the default editor font size.](.github/demo.png)

## Installation

To install `language-log` search for it in the Install pane of the Lumine settings, or run the command `lumine --install lumine-code/language-log`.

## Contributing

Got ideas to make this package better, found a bug, or want to help add new features? Just drop your thoughts on GitHub. Any feedback is welcome!
