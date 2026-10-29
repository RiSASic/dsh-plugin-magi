# Third-party notices

## Component scope

Only dsh-plugin-magi-ui distributes the font assets described below. Core, Agent Bridge, Synthesis, Code Review and Suite distribute no fonts; their generated package notices contain no local font-license path.

## MAGI Terminal Serif (subset)

- Source: Source Han Serif SC Heavy, from `SourceHanSerif-Heavy.ttc` face 2.
- Original copyright: Copyright © 2017 Adobe Systems Incorporated, with Reserved Font Name "Source".
- Version: Source Han Serif 1.001 (2017); the SC Heavy face is used.
- License: SIL Open Font License 1.1 (see `assets/fonts/OFL.txt`).
- Modification: subset to the codepoints in `tools/terminal-font-charset.txt`, converted to WOFF2, and renamed to `MAGI Terminal Serif` so the OFL Reserved Font Name is not reused. The modified font remains under the OFL.
- Scope: loaded only by the MAGI terminal panel in `lib/client.js`.

## FC明朝体-H

`FC明朝体-H.ttf` is **not** included in this package or repository. Its embedded
metadata identifies Copyright Fujitsu 1998 and provides no license grant that
would permit redistribution. It is not used by the shipped plugin. Font detection is not proof of a usage
license: no local-FC option is activated. Legacy `local-fc` settings are preserved
but render with the OFL default until usage permission can be established.

Primary license reference: https://github.com/adobe-fonts/source-han-serif/blob/master/LICENSE.txt
Fujitsu font documentation does not establish a redistribution grant for the supplied H font:
https://resources.global.fujitsu/software/manual/b1wd-3570/02z200/b3570-b-04-00.html
