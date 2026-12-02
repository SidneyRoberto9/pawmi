import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import {Devices} from './devices.js';

const ICONS = {
    mouse: 'input-mouse-symbolic',
    keyboard: 'input-keyboard-symbolic',
    headphones: 'audio-headphones-symbolic',
    gaming: 'input-gaming-symbolic',
    other: 'battery-symbolic',
};

const level = d => (d.charging || d.pct === null ? 0 : d.pct <= 10 ? 2 : d.pct <= 20 ? 1 : 0);

const text = d => (d.pct === null ? '⚡' : `${d.pct}%${d.charging ? ' ⚡' : ''}`);

export default class SidBattery {
    constructor(ext) {
        this._ext = ext;
    }

    enable() {
        this._button = new PanelMenu.Button(0.5, this._ext.metadata.name, true);
        this._box = new St.BoxLayout({style_class: 'sb-box'});
        this._button.add_child(this._box);
        Main.panel.addToStatusArea(this._ext.uuid, this._button);
        this._devices = new Devices(() => this._render());
        this._devices.start();
        this._render();
    }

    disable() {
        this._devices.destroy();
        this._button.destroy();
        this._devices = this._button = this._box = null;
    }

    _render() {
        if (!this._box)
            return;
        const list = this._devices.list();
        this._box.destroy_all_children();
        this._button.visible = list.length > 0;
        list.forEach(d => {
            const item = new St.BoxLayout({
                accessible_name: d.pct === null ? `${d.name} carregando` : `${d.name} ${d.pct}%`,
            });
            item.add_child(new St.Icon({icon_name: ICONS[d.kind] ?? ICONS.other, style_class: 'system-status-icon'}));
            item.add_child(new St.Label({text: text(d), style_class: `sb-label sb-t${level(d)}`, y_align: Clutter.ActorAlign.CENTER}));
            this._box.add_child(item);
        });
    }
}
