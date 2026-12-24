# Office source control

Set `OFFICE_REPOS_ROOT` to a directory containing one subdirectory per Office
company ID. Place each Git checkout directly under that company's directory.
The container can use individual read-only bind mounts to present checkouts
from different host locations under the same root.

```text
/office-repos/
  meadow/
    infinite-cassini/
    sheepjet/
```

Office discovers standalone checkouts with a `.git` directory. Bare
repositories and linked worktrees are outside this layout. The Git tab reads
local history and existing remote-tracking refs, so only refs present in the
checkout are listed. It shows the current working tree alongside a history
filter, which can select a release branch such as `build/1.2.5` once it exists.

Mount only the checkouts you intend to make visible to authorized Office
users. Keep the Office endpoint behind its existing access controls.
