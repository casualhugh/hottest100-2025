// Plain words are invitations; host permissions still require authentication.
const words = ('acorn amber anchor apple apron arrow atlas autumn badge bamboo banana basket beach beaver berry biscuit blanket blossom boat bottle breeze brick bridge brook bubble bucket butter button cactus camera candle canyon carrot castle cedar cherry circle cloud clover coast cocoa comet cookie coral cotton cricket crown crystal daisy dancer desert dinner dolphin dragon dream eagle earth echo ember engine falcon feather fern fiddle field fire flame flower forest fossil fountain fox garden garlic ginger globe grape gravel guitar hammer harbour hazel helmet honey island jacket jaguar jasmine jelly jungle kettle kitten koala ladder lagoon lantern lemon letter lilac lizard lobster lotus lucky lunch mango maple marble market meadow melon mint mirror monkey morning muffin music nectar noodle ocean olive orange orchid otter oyster paddle panda paper parrot pasta peach peanut pebble pencil pepper petal piano picnic pigeon pillow pizza planet pocket polar popcorn potato pumpkin puzzle rabbit rainbow raven reef ribbon river robin rocket roller saddle sailor salmon sand satin scarf scooter seashell shadow shark sheep shell silver skate slipper smile snake snow socks sparrow spice spider spoon spring spruce square star stone storm berries sugar summer summit sunset surfer swan table taco teapot tennis thistle tiger timber toast tomato torch tower tractor tulip turtle valley velvet violet waffle walnut water whale willow window winter wombat wonder zebra').split(' ');

module.exports = {
  words,
  generate(exists, pick) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const count = attempt < 6 ? 1 : attempt < 20 ? 2 : 3;
      const code = Array.from({ length: count }, () => words[pick(words.length)]).join('-');
      if (!exists(code)) return code;
    }
    throw new Error('Could not allocate a game code. Please try again.');
  }
};
