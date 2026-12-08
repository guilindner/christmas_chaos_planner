"""Every PixelLab prompt for the house. Changing a prompt here and re-running make.py with --force <id> redoes it."""

STYLE = 'cozy festive pixel art, warm colors'

# ---------------------------------------------------------------- characters (avatar roster)
# 64x64 canvas, low top-down 3/4 view, 8 rotations + a walk cycle south/east/north (west = east mirrored).
CHARACTERS = {
    'sweater-red': 'cute chibi young woman with light skin and brown hair in a bun, wearing a red ugly christmas sweater with a white reindeer pattern, blue jeans and brown boots',
    'santa': 'cute chibi Santa Claus with a big white beard, red suit with white fur trim, black belt with gold buckle, black boots, red hat',
    'mrs-claus': 'cute chibi Mrs. Claus, kind old woman with white hair in a bun and round glasses, red velvet dress with white fur trim and a green apron',
    'elf': 'cute chibi Christmas elf with pointy ears, green tunic with red collar and bells, striped red and white stockings, curly green shoes, green pointy hat',
    'snowman': 'cute chibi living snowman made of three snowballs, coal eyes, carrot nose, red knitted scarf, black top hat, little twig arms',
    'reindeer': 'cute chibi anthropomorphic reindeer standing upright on two legs, brown fur, small antlers, shiny red nose, wearing a cozy green scarf',
    'gingerbread': 'cute chibi gingerbread man cookie with white icing details, gumdrop buttons and a red bow tie',
    'penguin': 'cute chibi penguin standing upright, wearing a striped red and white knitted scarf and a blue beanie with a pompom',
    'nutcracker': 'cute chibi nutcracker toy soldier with a tall black hat, red jacket with gold buttons, white pants and a big wooden jaw',
    'grandma': 'cute chibi grandma with grey curly hair and glasses, wearing a purple ugly christmas sweater with tinsel, holding knitting needles',
    'grandpa': 'cute chibi grandpa with a bald head, white mustache and glasses, brown cardigan over a plaid shirt, holding a candy cane',
    'onesie-kid': 'cute chibi small kid wearing a brown reindeer onesie pajama with antlers on the hood, fuzzy slippers',
    'sweater-green': 'cute chibi young man with dark brown skin and short black hair, wearing a green ugly christmas sweater with a christmas tree pattern and a grey beanie, dark jeans',
    'sweater-blue': 'cute chibi young woman with tan skin and long black hair, wearing a blue ugly christmas sweater with white snowflakes, black leggings and white boots',
    'flannel': 'cute chibi bearded man with light skin and ginger hair, wearing a red and black plaid flannel shirt, jeans, a santa hat and holding a mug of hot cocoa',
    'candy-hoodie': 'cute chibi teenager with medium brown skin and curly hair, wearing a red and white candy cane striped hoodie and big headphones around the neck',
}
CHARACTER_LABELS = {
    'sweater-red': 'Reindeer sweater', 'santa': 'Santa', 'mrs-claus': 'Mrs. Claus', 'elf': 'Elf', 'snowman': 'Snowman',
    'reindeer': 'Reindeer', 'gingerbread': 'Gingerbread', 'penguin': 'Penguin', 'nutcracker': 'Nutcracker', 'grandma': 'Grandma',
    'grandpa': 'Grandpa', 'onesie-kid': 'Onesie kid', 'sweater-green': 'Tree sweater', 'sweater-blue': 'Snowflake sweater',
    'flannel': 'Cocoa lumberjack', 'candy-hoodie': 'Candy hoodie',
}
CHAR_SIZE = 64
WALK_DIRECTIONS = ['south', 'east', 'north']

# ---------------------------------------------------------------- objects (map-objects, transparent, 1 generation each)
# name: (description, width, height, view)
OBJECTS = {
    # living room
    'tree': ('a lush undecorated green christmas fir tree in a red ceramic pot, no ornaments, no lights, no star', 112, 160, 'low top-down'),
    'tree-grinch': ('a sad bare leafless brown twig standing in a red ceramic pot, one single green leaf', 112, 160, 'low top-down'),
    'fireplace': ('a cozy red brick fireplace with a dark wooden mantle shelf and an empty dark firebox with a few logs, no fire', 128, 112, 'side'),
    'flames': ('crackling orange and yellow campfire flames, no logs', 48, 48, 'side'),
    'flames-green': ('crackling eerie toxic green magical flames, no logs', 48, 48, 'side'),
    'sofa': ('a comfy dark green fabric sofa with red and white cushions, seen from the front', 128, 64, 'low top-down'),
    'armchair': ('a cozy red velvet armchair with a knitted blanket', 64, 64, 'low top-down'),
    'coffee-table': ('a low wooden coffee table with a plate of christmas cookies and a glass of milk', 96, 64, 'low top-down'),
    'rug': ('a large oval woven persian style rug lying on the floor, deep red center with ornate gold and green pattern and a cream fringe border, detailed texture', 192, 112, 'low top-down'),
    'bookshelf': ('a tall wooden bookshelf full of colorful books and a small snow globe', 64, 112, 'low top-down'),
    'piano': ('an upright wooden piano with christmas sheet music and a candle on top', 96, 88, 'low top-down'),
    'lamp': ('a tall brass floor lamp with a warm glowing cream lampshade', 32, 80, 'low top-down'),
    'poinsettia': ('a red poinsettia plant in a gold pot', 32, 48, 'low top-down'),
    'window': ('a white wooden framed window with four panes showing a dark blue snowy night sky', 96, 80, 'side'),
    'gauge': ('a vintage round brass pressure gauge dial with a green yellow and red scale, no needle, no text', 64, 64, 'side'),
    'present-red': ('a small wrapped christmas present box with red paper and a gold ribbon bow', 32, 32, 'low top-down'),
    'present-green': ('a small wrapped christmas present box with green paper and a red ribbon bow', 32, 32, 'low top-down'),
    'present-blue': ('a small wrapped christmas present box with blue paper with white snowflakes and a silver bow', 32, 32, 'low top-down'),
    # kitchen
    'counter': ('a long kitchen counter with wooden cabinets, a sink, a stovetop with a steaming pot and a cutting board', 224, 80, 'low top-down'),
    'fridge': ('a full tall retro cream colored two-door kitchen refrigerator standing on the floor, chrome handles, a child drawing stuck on the door, whole fridge visible', 64, 112, 'low top-down'),
    'island': ('a long wooden kitchen island cabinet with drawers and a white marble countertop, a roast turkey platter, a pumpkin pie and a salad bowl on top, the whole island visible', 160, 96, 'low top-down'),
    'dining-table': ('a dining table with a white tablecloth, red candles, plates and four wooden chairs, seen from above', 160, 128, 'high top-down'),
    # hallway & closet
    'coat-rack': ('a wooden coat rack with winter coats, a red scarf and a beanie', 48, 96, 'low top-down'),
    'boots': ('a boot tray with snowy winter boots', 64, 32, 'low top-down'),
    'doormat': ('a brown festive doormat with a holly pattern, seen from above', 80, 40, 'high top-down'),
    'runner': ('a long narrow woven hallway runner carpet lying on the floor, navy blue with a red and cream geometric pattern and fringed ends, vertical, detailed texture', 48, 192, 'high top-down'),
    'console': ('a small wooden hallway console table with a bowl of keys and a vase of holly', 80, 56, 'low top-down'),
    'fusebox': ('a grey metal electrical fuse box on a wall with warning stickers and a big red lever switch pointing up', 40, 56, 'side'),
    'fusebox-down': ('a grey metal electrical fuse box on a wall with warning stickers and a big glowing green lever switch pointing down', 40, 56, 'side'),
    'boxes': ('stacked brown cardboard moving boxes, one overflowing with tinsel and christmas decorations', 64, 64, 'low top-down'),
    'broom': ('a broom and a mop in a metal bucket', 40, 64, 'low top-down'),
}

# Animated objects: object name -> (animation description, frame count)
OBJECT_ANIMS = {
    'flames': ('flames flickering and dancing, looping', 8),
    'flames-green': ('flames flickering and dancing, looping', 8),
}

# ---------------------------------------------------------------- tilesets: each gives two seamless base textures
# name: (lower, upper) -> files <name>-lower.png and <name>-upper.png (32x32)
TILESETS = {
    'floors-a': ('warm honey oak wooden floorboards, indoor floor', 'black and white checkered kitchen floor tiles'),
    'floors-b': ('dark slate grey stone hallway floor tiles', 'worn dark walnut parquet floor'),
    'walls': ('deep red victorian damask wallpaper with a subtle gold pattern', 'mint green glossy kitchen wall tiles'),
}

# ---------------------------------------------------------------- ornament icons (create-image-pixen, 1 generation each)
ICON_SIZE = 32
ICONS = {
    'bauble-red': 'a shiny red christmas bauble ornament with a silver cap',
    'bauble-gold': 'a shiny gold christmas bauble ornament with a silver cap',
    'bauble-blue': 'a shiny blue christmas bauble ornament with a silver cap',
    'candy-cane': 'a red and white striped candy cane',
    'lights': 'a single glowing yellow christmas light bulb',
    'bell': 'a small golden jingle bell with a red bow',
    'star': 'a shining golden five pointed star',
    'pizza': 'a slice of pepperoni pizza',
    'disco-ball': 'a sparkling silver mirror disco ball',
    'rubber-chicken': 'a yellow rubber chicken toy',
    'pickle': 'a green pickle christmas ornament',
    'angel': 'a little christmas angel with white robe, golden hair and wings',
}
