const config = {
  type   : Phaser.AUTO,
  width  : 1280,
  height : 720,
  parent : document.body,
  backgroundColor: '#06060f',
  physics: {
    default: 'arcade',
    arcade : { gravity: { y: 0 }, debug: false }
  },
  scene: [ GameScene ]
};

new Phaser.Game(config);
