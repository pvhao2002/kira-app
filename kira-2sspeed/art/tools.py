"""Where things are. `.tools` holds what setup.sh fetches; it is not kept in the repository."""
import os
from pathlib import Path

HERE = Path(__file__).parent
TOOLS = Path(os.environ.get('KIRA_ART_TOOLS', HERE / '.tools'))
BODY = TOOLS / 'makehuman/makehuman/data'      # the human body, CC0
FONTS = TOOLS / 'fonts'                        # for shop signs, OFL
TRACKS = TOOLS / 'tracks.json'                 # the ten roads as the game lays them out
CACHE = TOOLS / 'cache'
OUT = HERE.parent / 'kira-2sspeed-ui/src/art'
