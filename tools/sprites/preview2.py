import sys
from PIL import Image
import rooms
ims=[rooms.room_shell().crop()[0]]+[f().crop()[0] for f in (rooms.plant, lambda: rooms.plant(True), rooms.sofa, rooms.reception, rooms.water_cooler, rooms.news_stand, rooms.trophy_case, rooms.basket)]+[rooms.tile(t).crop()[0] for t in ("corridor","lobby","lobby2")]
W=sum(i.width+6 for i in ims); H=max(i.height for i in ims)+6
sh=Image.new("RGBA",(W,H),(24,20,37,255)); x=3
for i in ims: sh.alpha_composite(i,(x,H-i.height-3)); x+=i.width+6
sh.resize((W*2,H*2),Image.NEAREST).save(sys.argv[1])
