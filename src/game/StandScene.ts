/**
 * The plaza around the CoinGecko stand: Sol City's ground as one picture, the
 * building with its live screens, and Gekko in front of it. In the city this
 * is part of a much larger Tiled map with players walking through it.
 */
import * as Phaser from "phaser";
import { createCoinGeckoStand, readCoinGeckoScreens } from "./CoinGeckoStand";

/** World pixels. The building's spot is the one it has in the city's map. */
const PLAZA = { w: 960, h: 624 };
const BUILDING = { x: 288, y: 216 };
const GEKKO = { x: 396, y: 476 };
const FOCUS = { x: 480, y: 372 };
/** What must fit on screen: the whole building and Gekko. */
const FRAME = { w: 420, h: 290 };

export class StandScene extends Phaser.Scene {
  constructor(private onTalk: () => void) { super("stand"); }

  preload() {
    this.load.image("plaza", "/assets/city/plaza.png");
    this.load.image("building", "/assets/city/building.png");
    this.load.spritesheet("gekko", "/assets/sprites/CoinGecko.png", { frameWidth: 64, frameHeight: 64 });
  }

  create() {
    this.add.image(0, 0, "plaza").setOrigin(0);
    const building = this.add.image(BUILDING.x, BUILDING.y, "building").setOrigin(0).setDepth(1);
    const stop = createCoinGeckoStand(this, readCoinGeckoScreens(building), building);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);

    this.anims.create({ key: "idle", frames: this.anims.generateFrameNumbers("gekko", {}), frameRate: 5, repeat: -1 });
    const gekko = this.add.sprite(GEKKO.x, GEKKO.y, "gekko").setOrigin(0.5, 1).setDepth(3).play("idle");
    for (const target of [gekko, building]) target.setInteractive({ useHandCursor: true }).on("pointerup", this.onTalk);

    this.fit();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fit, this);
  }

  /** Whole zoom steps keep the pixels square; a small phone gets a fraction. */
  private fit() {
    const { width, height } = this.scale;
    const room = Math.min(width / FRAME.w, height / FRAME.h);
    const cover = Math.max(width / PLAZA.w, height / PLAZA.h);
    const zoom = Math.max(room >= 1 ? Math.floor(room) : room, cover);
    this.cameras.main.setBounds(0, 0, PLAZA.w, PLAZA.h).setZoom(zoom).centerOn(FOCUS.x, FOCUS.y);
  }
}
