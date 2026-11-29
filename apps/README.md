# Apps

Real projects built on svjeez, kept here while they take shape. Each one is its own workspace package and depends on
svjeez packages the way an outside project would. When an app is ready, it moves to its own repository.

- [embroidery](embroidery): Dori's embroidery studio, a phulkari card in any pattern, thread, colour and cloth.
- [tab-player](tab-player): plays and edits guitar tab, with an agent bridge for edits and highlights.

`bun run deploy:apps` (from the repo root) builds both and ships them with [alchemy.run.ts](alchemy.run.ts): embroidery to
https://embroidery.texoport.in and the tab player to https://tabs.texoport.in.
