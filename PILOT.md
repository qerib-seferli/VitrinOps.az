# VitrinOps · Meyvəçi pilotu

## Audit və nəticə

| Hissə | Son repo ZIP-ində gördüyüm vəziyyət | Yenilənmiş davranış və yoxlama |
|---|---|---|
| Mobil görünüş | Dörd icmal göstəricisi tək sütuna düşürdü. Dar cədvəldə status və uzun mətn kəsilirdi. | İcmal 2×2, filtrlər 3×2, başlıqda zəng və profil nişanı, tapşırıqlarda oxunaqlı sətirlər. Chromium 320–1280 px-də əsas ekranlar keçdi. |
| Müdir və işçi | Filial seçimi, rollar, QR və tarixçə mövcud idi. Tapşırığın yaradılmasında foto tələb olunurdu, nəticənin bitirilməsində ayrıca foto axını yox idi. | Admin şirkətlərdən, müdir icmaldan, işçi İşlərim ekranından başlayır. Müdir tapşırığı fotosuz verir. İşçi nəticəni 1–2 kamera fotosu və eyni zona QR-si ilə təhvil verir. |
| İş vaxtı və təhvil | İcra taymeri və tarixçə mövcud idi. | İcra vaxtı ilə yoxlama vaxtı ayrıdır. Təhvil və düzəliş açıq siyahıda göstərilir. |
| Mağaza planı | Düzbucaqlı sahə, QR, təxmini GPS və son QR nişanları var idi. | Ölçü və sahə görünür, zona çəkilir və redaktədə sürüşdürülür. Hazır kontur formaları və künclərlə sərbəst kontur var. QR və GPS markerləri vizual ayrılır. |
| Foto və cron | Cron çağırışının POST 200 qaytarması əvvəlki ekran görüntüsündə təsdiqlənib. | Nəticə fotoşəkilləri eyni şəxsi Storage bölməsindədir. SQL sınağında düzgün QR ilə nəticə saxlandı. 24 saat sonra fiziki silinmə canlı layihədə ayrıca yoxlanmalıdır. |
| Yayımlanma | ZIP-də GitHub Pages tətbiqi var. Cari Supabase quraşdırması əvvəlki müşahidələrə əsaslanır. | Canlı mühitə tətbiq edilməyib. Domen, avtomatik kart ödənişi və bağlı tətbiq üçün cihaz push bildirişi ayrıca mərhələdir. |

## Tətbiq

1. İlk olaraq Supabase SQL Editor-da yalnız **supabase/migrations/20261205_pilot.sql** faylını bütöv işə sal. Uğurdan sonra GitHub Pages reponun kökündə **assets/app.js**, **assets/app.css** və **sw.js** fayllarını əvəz et. SQL və GitHub addımlarını arxa-arxaya tamamla, sonra açıq tətbiq tablarını bağlayıb yenidən aç. Köhnə klient nəticə göndərərkən yeni foto qaydasına uyğun ekranı göstərmir.
2. SQL mövcud bazaya sütunlar, kontur funksiyası və nəticə göndərmə funksiyası əlavə edir. Funksiya imzası uyğunsuz olsa tranzaksiya geri çevrilir. Köhnə şəkillər və tarixçə saxlanır. Edge Function yerləşdirmə və cron quruluşu əvvəldən aktiv olan layihədə qalır.
3. **Mağazalar → Meyvəçi → Giriş linki** vasitəsilə cari linki götür. Ekran görüntüsündə əvvəlki kod “veyveci” idi. Paneldə görünən cari kodu əsas götür.

## Admin kimi mağazanı necə açıram?

1. Əsas girişdən administrator e-poçtu ilə daxil ol. **Mağazalar** bölməsində Meyvəçi şirkətini və mövcud filialını aç. İkinci yerdə sınaq üçün ayrıca şirkət və mağaza yarada bilərsən.
2. **Düzəliş** bölməsində ad, giriş kodu, əlaqə, loqo, enli banner və rəngləri yoxla. En və dərinlik planın iki üfüqi ölçüsüdür. 17 × 14 m düzbucaqlı çərçivə 238 m²-dir. Maili və girintili sahələrdə xarici çərçivənin enini və dərinliyini yaz, sonra **Kontur** ilə faktiki sərhədi çək. Tavan hündürlüyü daxil edilmir.
3. Planın fiziki mərkəzində durub mağaza düzəlişində **Olduğum yeri planın mərkəzi et** düyməsini seçə bilərsən. Plan telefon nöqtəsini şimal yuxarı istiqamətli çərçivədə hesablayır. Telefonun dəqiqliyini ayrıca qeyd et.
4. **Komanda** bölməsində bir müdir və iki işçi yarat. Hər şəxs öz nömrəsi və müvəqqəti şifrəsi ilə filial linkindən daxil olur və ilk girişdə şifrəni dəyişir.

## Müdir kimi işi necə verirəm?

1. **Plan → Zona əlavə et** ilə “Meyvə-tərəvəz vitrini” və “İçkilər rəfi” zonalarını yarat. Element, şöbə və məsulu seç. Plana çək və ya sol, yuxarı, en və dərinlik faizlərini daxil et. Mövcud zonanı dəyişmək üçün zonanı aç, **Düzəliş** seç və yaşıl düzbucaqlının içindən tutub sürüşdür. Yadda saxla.
2. Hər zona üçün QR-ni aç, çap et və uyğun yerə yerləşdir. İki QR pilotda səhv zonanı sınamaq üçündür.
3. **İşlər → Yeni mövzu** bölməsində “Vitrini yoxla” adlı tapşırıq aç. Zonaya, icraçıya, yoxlayana və son vaxta bax. Qeydə “Boş yerləri bildir və vitrin görünüşünün fotosunu çək” yaz.
4. İş **Yoxlamadadır** olduqda aç. Nəticə fotosuna və qeydə bax. Qiymətləndirib **Təsdiqlə** və ya səbəb yazıb **Düzəlişə qaytar**. Təhvil lazım gələrsə yeni icraçını, səbəbi və qalan işi yaz.

## İşçi kimi necə tamamlayıram?

1. Filial linkindən öz telefon nömrənlə daxil ol. **İşlərim → Növbəyə keç → İşə başladım**. Səs istəyirsənsə zəngi aç, **Səsi aç** seç. Telefon mövqeyini paylaşmaq üçün aktiv növbədə **Konumu paylaş** seç və brauzer icazəsini ver.
2. Tapşırığı aç, **QR oxut və başla** seç və tapşırığın zonasındakı QR-ni oxut. Təhvil verilmiş tapşırığı əvvəlcə qəbul et.
3. **QR oxut və bitir** seç. Nəticəni yaz, 1–2 foto çək və eyni zona QR-sini oxut. İş yoxlamaya keçir, icra taymeri dayanır. Təsdiqi və ya düzəliş səbəbini öz hesabında görəcəksən.

## Qəbul sınağı

| Sınaq | Keçid şərti | Hazırkı nəticə |
|---|---|---|
| 320–1280 px, kompakt ekranlar | İcmal və filtrlər düzgün düzülür, səhifə sağa daşmır, tarix və kontur seçimləri açılır. | Keçdi · Chromium və əvəzlənmiş API cavabları |
| Səs düyməsi | Açıq və bağlı mətnlər dəyişir. Yeni tapşırığın səsi ayrı cihazda eşidilir. | Düymə keçdi · canlı bildiriş cihazda yoxlanmalıdır |
| Müdir → işçi → müdir | İş fotosuz təyin olunur, işçi foto və düzgün QR ilə nəticəni göndərir, müdir bağlayır. | Miqrasiya sınağı keçdi · mövcud SQL funksiyalarının sınaq əvəzediciləri ilə. Meyvəçidə iki hesabla yoxlanmalıdır |
| Səhv QR və istisnalar | Hər iki mərhələdə səhv QR rədd olunur. Əlavə vaxt, düzəliş, təhvil və son təsdiq düzgün tarixçəyə düşür. | Son mərhələdə səhv QR üzrə yerli tranzaksiya sınağı keçdi · tam axın canlı yoxlanmalıdır |
| Plan və GPS | İki telefonda plan açılır. Giriş, vitrin və uzaq şöbə üzrə telefon dəqiqliyi, siqnal yaşı və son QR qeyd edilir. | Kontur interfeysi keçdi · GPS cihazda və mağazada yoxlanmalıdır |
| iOS, Android, şəkil müddəti | Kamera açılır, foto sonradan görünür, 24 saat sonra Storage obyekti silinir, tarixçə qalır. | Canlı cihazda yoxlanmalıdır |
| İkinci mağaza | Ayrı şirkət, loqo və rənglə işçi linki açılır. Bir mağazanın işçi hesabı digər mağazanın işini və fotosunu görə bilmir. | Canlı rollarla yoxlanmalıdır |

Meyvəçidə təyin edilmiş zona, son QR və GPS məlumatına ayrı bax. Zəif və köhnə siqnalda planda son QR qalır. Telefon məkanı ilə mağaza daxilində metrlik dəqiqlik və avtomatik çıxış qərarı vəd edilməməlidir.

## Mağaza sahibinə 5 dəqiqəlik nümayiş

- **0:00–1:00** · Meyvəçi loqolu işçi girişini və müdir panelini iki cihazda göstər. Planı aç və “Meyvə-tərəvəz vitrini” zonasını seç.
- **1:00–2:00** · Müdir “Vitrini yoxla” işini verir. İşçi öz ekranında tapşırığı görür.
- **2:00–3:00** · İşçi zona QR-sini oxudur. Müdir icra statusunu və vaxtı görür.
- **3:00–4:00** · İşçi qeyd və foto çəkir, eyni QR ilə nəticəni göndərir. İcra vaxtı dayanır.
- **4:00–5:00** · Müdir foto və qeydə baxıb işi təsdiqləyir. Tarixçədə kimin nə vaxt nə etdiyini göstər.

**Qısa təklif mətni**

VitrinOps mağazada tapşırıqları şöbə və işçi üzrə verir, QR ilə icranın başlanmasını və bitməsini qeyd edir, nəticə fotosunu və təsdiqi bir tarixçədə saxlayır. Meyvəçidə bir iş günü ərzində iki şöbə ilə sınaq keçirək. Sınağın sonunda işin təyinatdan təsdiqə qədər nə qədər rahat getdiyinə baxaq. Uyğun olsa, mağazanın ölçüsünə və ehtiyacına görə aylıq abunəni razılaşdıraq. Telefonla mağaza daxilində konum dəqiqliyini pilotda ayrıca ölçürük.

## İkinci pilot düzəlişi

Əvvəlki pilot SQL-i bazada tətbiq edilmiş olmalıdır. Bu paketdə SQL Editor-da **supabase/migrations/20261205_pilot_ui.sql** faylını bütöv işə sal. Sonra GitHub Pages kökündə **assets/app.js**, **assets/app.css** və **sw.js** fayllarını əvəz et. Dəyişən bu təlimatı da repoda yeniləyə bilərsən.

- **En və dərinlik** metr ilə daxil edilir. 50 sm üçün 0,50 m yaz. Saxlanılmış zonaların faiz koordinatları qorunur. Boş zonanın silinməsi QR-ni də ləğv edir. Tapşırıq tarixçəsi olan zona qorunur.
- **Məkan** üçün istifadəçi cihaz icazəsini verir. Aktiv növbədə, tətbiq açıqkən paylaşım başlaya bilər. Fasilə və çıxış paylaşımı dayandırır. Zəif siqnal və köhnə QR ayrıca şərh olunur.
- **Quraşdırma** düyməsi brauzerin dəstəklədiyi pəncərəni açır və ya addımları göstərir. Bildiriş icazəsi tətbiq açıq sessiyada istifadə oluna bilər. Tam bağlı tətbiq üçün serverdən Web Push bu yeniləmənin hissəsi deyil.
- **Yoxlama** ssenarisi: iki foto çək, önizləmədə böyüt, X ilə birini sil. Növbədə başlama və bitmə təqvimlərini bir-bir aç. Növbəyə başla, fasilə ver, qayıt və növbəni bitir. Sonra sınaq filialında 1 × 3 m boş zona yarat, planı yoxla və onu sil.
