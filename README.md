# ekomobilweb

Kocaeli için sade, harita merkezli Ekomobil web uygulaması. Kocaelikart tasarım dilini, Manrope fontunu ve yeşil renk paletini kullanır.

## Çalıştırma

Node.js 22+ ve Python 3.10+ gerekir. Python XLSX okuyucusunu bir kez kur:

```sh
python -m pip install -r scripts/requirements-portal.txt
npm start
```

Ardından http://127.0.0.1:3010/ adresini aç. Ön yüz ve veri API'si aynı sunucuda çalışır; başka proje, Flutter kurulumu veya 8090 portunda ayrı servis gerekmez. Node tarafında ek npm bağımlılığı yoktur.

Python farklı bir konumdaysa `PORTAL_PYTHON` değişkenini Python çalıştırılabilir dosyasının yoluna ayarla. Port için `PORT` (varsayılan 3010), dinleme adresi için `HOST` (varsayılan 127.0.0.1) kullanılabilir. Sunucuya dağıtım ve HTTPS yapılandırması ayrıca yapılır.

İlk çalıştırmada resmî portal dosyaları indirilir ve işlenir. Yaklaşık 100 MB sefer dosyası nedeniyle bu işlem birkaç dakika sürebilir. Veri hazır olduğunda sayfayı yenile. Sonraki çalıştırmalar `.portal-cache/` altındaki son başarılı paketi kullanır. Bu klasör Git'e alınmaz.

## Özellikler

- Gerçek OpenStreetMap haritası, durak grupları ve ulaşım filtreleri.
- OpenStreetMap / Photon üzerinden yer ve adres araması.
- GTFS tarifeleri üzerinden doğrudan ve aynı durakta tek aktarmalı yolculuklar.
- Hat rengine göre güzergâh çizgisi, yön seçimi, durak sırası ve grid içinde kalkış saatleri.
- Durak kartında geçen hatlar ve buradan / buraya seçimi.
- Tarayıcıda favoriler ve ayarlar.

## Veri ve sınırlar

Ulaşım verisi Kocaeli Açık Veri Portalı'nın herkese açık API'sinden gelir. Kullanıcı hesabı veya API anahtarı gerekmez. Saatler tarifelidir; canlı GPS veya gecikme bilgisi değildir. Yürüyüş süreleri yaklaşık mesafeden hesaplanır; yaya yolu, kampüs kapısı ve erişilebilirlik doğrulanmaz. Rota motoru tüm olası çok aktarmalı yolculukları aramaz.

Yer aramasında Photon'un genel demo servisi kullanılır; makul istek sınırı, bekleme kuyruğu ve bellek önbelleği uygulanır. Daha yüksek kullanım için `PHOTON_API_URL` ile ayrı bir Photon sunucusu yapılandırılmalıdır. Konum izni yalnız kullanıcı isteğiyle alınır. Favoriler ve tercihler tarayıcıda saklanır.

Kaynaklar: https://veri.kocaeli.bel.tr/ · https://github.com/komoot/photon · https://www.openstreetmap.org/copyright

`docs/open-data-integration.md` önceki Flutter entegrasyonunun teknik geçmişini de içerir. Bu bağımsız web deposunda güncel çalıştırma talimatı bu README'dir; ön yüz `public/`, ortak veri işleyicileri `scripts/` altındadır.

## Kontroller

```sh
npm run check
npm test
npm run test:python
```

Leaflet ve Manrope üçüncü taraf lisansları `THIRD_PARTY_NOTICES.md` ve `public/assets/` altında bulunur. Bu proje görsel prototiptir; resmî belediye yayını olduğu iddiası taşımaz.
