# VitrinOps 2.0

Mağaza növbələri, iş zəncirləri, təhvil, yoxlama və filial hesabatları.

## Mövcud layihəyə toplu yeniləmə

1. **Supabase → SQL Editor** bölməsində bu faylları sırayla tam işlədin:
   - `supabase/pilot-upgrade.sql`
   - `supabase/service-upgrade.sql`
   - `supabase/device-upgrade.sql`
   Hər faylın son əmri `commit;`-dir. Bu ardıcıllıq əsas `setup.sql` və `management-upgrade.sql` artıq işlədilmiş layihə üçündür.
2. **Supabase → Edge Functions** bölməsində `kiosk-login` funksiyasını `supabase/functions/kiosk-login/index.ts` faylından yerləşdirin. Legacy JWT gateway yoxlamasını söndürün. Bu funksiya filiala bağlı cihazı və aktiv işçi profilini serverdə yoxladıqdan sonra əməkdaşın Supabase Auth şifrəsini təsdiqləyir. Server dəyişənləri mövcud Supabase layihəsindən gəlir.
3. ZIP-dəki faylları GitHub reposunun kökünə eyni qovluq yolları ilə yükləyin. **Actions** yoxlamasını və yayımı gözləyin.

## Meyvəçi MİDA qəbul sınağı

1. Şirkət admini **Quruluş → Filiallar / Şöbələr / Vəzifələr / Əməkdaşlar** bölmələrində quruluşu və heyəti hazırlayır.
2. Müdir **Quruluş → İş şablonları** bölməsində «Göyərti · mal qəbulundan vitrinə» ardıcıllığını seçir və əməkdaşları təyin edir.
3. **Quruluş → Növbələr** bölməsində heyətin növbə və fasilələrini qaralamaya əlavə edir. Gündəlik və ya həftəlik təkrarı toplu hazırlamaq olar. Növbələri və iş şablonunu dərc edir.
4. İşçi öz növbəsini və tapşırığını başladır. Malı anbara, qaiməni sənəd məsuluna ötürür. Anbardar qəbul edib satıcıya ötürür. Satıcı işi tamamlayır. Təyin edilən yoxlayan foto və ulduzla qərar verir.
5. Sahibkar **Hesabatlar → Tamamlanma** bölməsində hadisələri açır. **Filialları müqayisə et** düyməsi tarix aralığı üzrə öz şirkətlərinin filial nəticələrini göstərir.
6. Rəhbər **Etiraz** kateqoriyasında hazır səbəb əlavə edir. İşçi yoxlamaya etiraz edir. Şirkət və ya filial admini öz yoxlamasına aid olmayan etirazı həll edir. Mənfi anonim rəy müştəri şikayətləri siyahısında avtomatik açılır.
7. Bonus üçün admin minimum tamamlanan iş sayı və vaxtında icra faizini seçir. Namizədliyə verilən qərar dövr və qayda üzrə saxlanır.

## Ortaq planşet və abunə

Şirkət və ya filial admini **Quruluş → Ortaq planşetlər** bölməsində cihaz yaradır və göstərilən qoşulma keçidini həmin planşetdə açır. Keçidi yalnız səlahiyyətli şəxsə verin. İşçi adını seçir və şəxsi şifrəsini daxil edir. E-poçt siyahıda göstərilmir. Kiliddən sonra növbəti işçi öz hesabını seçə bilir. Deaktiv cihazda siyahı və yeni giriş bağlanır. Artıq açıq sessiya öz kilid müddətinə tabedir.

Platforma admini **Quruluş → Abunələr** bölməsində şirkət paketini, vəziyyətini və müddətini qeyd edir. Şirkət admini öz məlumatını görür. Ödəniş qəbulu və avtomatik hesab kəsilməsi qoşulmayıb. Üz təsdiqi və barmaq izi girişinə uyğun inteqrasiya seçilməlidir.

## Foto saxlanması və yoxlamalar

Foto JPEG kimi yenidən kodlanır. Uzun tərəf maksimum 1280 piksel, fayl maksimum 450 KB olur. Foto 48 saat sonra əlçatmaz olur. Əvvəldən quraşdırılmış planlı iş müddəti bitmiş obyektləri Storage API ilə silir. Tapşırıq, ulduz və audit tarixçəsi qalır.

`npm ci` və `npm test` lokal PostgreSQL sınağını işlədir. Ayrı şirkət məlumatları, müvəqqəti şifrə şərti, növbə və təhvil, etiraz, şikayət, bonus, cihaz qeydiyyatı və abunə sərhədləri yoxlanır. Sınaq Auth və Storage interfeyslərini lokal cədvəllərlə modelləşdirir. Canlı Supabase cihaz girişi, foto silinməsi, ehtiyat nüsxədən bərpa və real iş günü deploydan sonra ayrıca yoxlanmalıdır.
