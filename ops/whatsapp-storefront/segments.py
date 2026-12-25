from pathlib import Path
import sys,shutil
root=Path(sys.argv[1])
for page in root.rglob('index.html'):
 for chunk in page.parent.glob('__next.*/**/*.txt'):
  shutil.copyfile(chunk,page.parent/'.'.join(chunk.relative_to(page.parent).parts))
