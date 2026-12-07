# VitrinOps 2.0

Mağaza növbələri, iş zəncirləri, təhvil, yoxlama və filial hesabatları.

## Mövcud layihəyə toplu yeniləmə

Bu dəyişikliklər yüklənmiş son GitHub ZIP-i üzərində hazırlanıb.

1. **Supabase → SQL Editor** bölməsində `supabase/workspace-upgrade.sql` faylını bütöv işlədin. Bu fayl hazır quraşdırmanın üzərinə növbə təhvili və planşetin kilid müddətini əlavə edir.
2. ZIP-in içindəki faylları GitHub reposunun kökünə, qovluq yollarını saxlayaraq yükləyin. GitHub Pages yayımlandıqdan sonra tətbiqi yenidən açın.

Yeni Supabase layihəsi qurursunuzsa əvvəlcə `setup.sql`, `management-upgrade.sql`, `pilot-upgrade.sql`, `service-upgrade.sql` və `device-upgrade.sql` ardıcıllığını tamamlayın. Hazır layihədə onların təkrarına ehtiyac yoxdur. Mövcud `kiosk-login` və `provision-user` funksiyaları istifadə olunur.

## Meyvəçi MİDA qəbul sınağı

1. Şirkət admini **Quruluş → Filiallar / Şöbələr / Vəzifələr / Əməkdaşlar** bölmələrində quruluşu və heyəti hazırlayır.
2. Müdir **Quruluş → İş şablonları** bölməsində «Göyərti · mal qəbulundan vitrinə» ardıcıllığını seçir və əməkdaşları təyin edir.
3. **Quruluş → Növbələr** bölməsində heyətin növbə və fasilələrini qaralamaya əlavə edir. Gündəlik və ya həftəlik təkrarı toplu hazırlamaq olar. Növbələri və iş şablonunu dərc edir.
4. İşçi öz növbəsini və tapşırığını başladır. Malı anbara, qaiməni sənəd məsuluna ötürür. Anbardar qəbul edib satıcıya ötürür. Satıcı işi tamamlayır. Təyin edilən yoxlayan foto və ulduzla qərar verir.
5. Sahibkar **Hesabatlar → Tamamlanma** bölməsində hadisələri açır. **Filialları müqayisə et** düyməsi tarix aralığı üzrə öz şirkətlərinin filial nəticələrini göstərir.
6. Rəhbər **Etiraz** kateqoriyasında hazır səbəb əlavə edir. İşçi yoxlamaya etiraz edir. Şirkət və ya filial admini öz yoxlamasına aid olmayan etirazı həll edir. Mənfi anonim rəy müştəri şikayətləri siyahısında avtomatik açılır.
7. Bonus üçün admin minimum tamamlanan iş sayı və vaxtında icra faizini seçir. Namizədliyə verilən qərar dövr və qayda üzrə saxlanır.

## Ortaq planşet və abunə

Şirkət və ya filial admini **Quruluş → Ortaq planşetlər** bölməsində cihaz yaradır və göstərilən qoşulma keçidini həmin planşetdə açır. Keçidi yalnız səlahiyyətli şəxsə verin. İşçi adını seçir və şəxsi şifrəsini daxil edir. E-poçt siyahıda göstərilmir. Admin hər qoşulmuş planşet üçün 1–5 dəqiqəlik fəaliyyətsizlik müddəti seçə və həmin cihazda kameranın açıldığını yoxlaya bilər. Kiliddən sonra növbəti işçi öz hesabını seçə bilir. Deaktiv cihazda siyahı və yeni giriş bağlanır. Artıq açıq sessiya öz kilid müddətinə tabedir.

Platforma admini **Quruluş → Abunələr** bölməsində şirkət paketini, vəziyyətini və müddətini qeyd edir. Şirkət admini öz məlumatını görür. Ödəniş qəbulu və avtomatik hesab kəsilməsi qoşulmayıb. Üz tanıma, ortaq cihazda barmaq izi ilə əməkdaşın müəyyənləşdirilməsi və şəxsi telefonda cihaz açarı hazır paketə daxil edilməyib. Kamera testi yalnız kamera icazəsini yoxlayır.

**Növbə təhvili.** İşçi «Növbəm» bölməsindən alan əməkdaşı seçir və açıq işləri qısa qeyddə yazır. Alan əməkdaş növbə təhvilini öz hesabından təsdiqləyir. Göndərilmiş təhvil açıq qaldığı müddətdə göndərənin növbəsi bağlana bilməz. Göndərən qəbuldan əvvəl sorğunu ləğv edə bilər. Mövcud tapşırıqların məsulu iş zəncirində ayrıca dəyişdirilir.

**Bağlantı kəsildikdə.** Açıq formanın məlumatları ekranda qalır. Bağlantı gəldikdə göndərmə düyməsinə yenidən basın. Avtomatik oflayn göndəriş növbəsi qurulmayıb.

## Foto saxlanması və yoxlamalar

Foto JPEG kimi yenidən kodlanır. Uzun tərəf maksimum 1280 piksel, fayl maksimum 450 KB olur. Foto 48 saat sonra əlçatmaz olur. Əvvəldən quraşdırılmış planlı iş müddəti bitmiş obyektləri Storage API ilə silir. Tapşırıq, ulduz və audit tarixçəsi qalır.

`npm ci` və `npm test` lokal PostgreSQL sınağını işlədir. Ayrı şirkət məlumatları, müvəqqəti şifrə şərti, növbə və təhvil, etiraz, şikayət, bonus, cihaz qeydiyyatı və abunə sərhədləri yoxlanır. Sınaq Auth və Storage interfeyslərini lokal cədvəllərlə modelləşdirir. Canlı Supabase cihaz girişi, foto silinməsi, ehtiyat nüsxədən bərpa və real iş günü deploydan sonra ayrıca yoxlanmalıdır.
