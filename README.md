# VitrinOps 2.0

Azərbaycan dilində mağaza əməliyyatlarını idarə edən çoxşirkətli veb tətbiqi.

## Quraşdırma

1. Supabase Authentication → Users bölməsində `qerib.seferli@vitrinops.az` hesabının UID-sini yoxlayın. `supabase/setup.sql` hesabı və verilmiş UID-ni yoxlayır. Uyğunluq varsa platforma admini səlahiyyəti verir.
2. SQL Editor-də `supabase/setup.sql` faylını tam işlədin. SQL bir tranzaksiyadır. Açıq qeydiyyatı Authentication ayarlarında söndürün. `config.toml` lokal konfiqurasiyadır və Dashboard ayarını özü dəyişmir.
3. Supabase Edge Functions vasitəsilə `supabase/functions/provision-user/index.ts` və `supabase/functions/proof-cleanup/index.ts` fayllarını yerləşdirin. Bu funksiyalarda gateway JWT yoxlamasını söndürün. Birinci funksiya JWT-ni Auth ilə yoxlayır, ikinci funksiya ayrıca məxfi başlıq tələb edir.
4. Təsadüfi, yüksək entropiyalı bir sirri Edge Function Secrets bölməsində `PROOF_CLEANUP_SECRET`, Vault bölməsində isə `vitrinops_proof_cleanup` adı ilə saxlayın. Hər iki dəyər eyni olmalıdır. Bundan sonra `supabase/cleanup-schedule.sql` faylını SQL Editor-də işlədin.
5. Reponun kökündəki statik faylları HTTPS ilə yayımlayın. Kommersiya yayımı üçün sahib olduğunuz domen və uyğun statik hostinq istifadə edin. Frontend yalnız layihə URL-i və publishable açar istifadə edir. Server açarları yalnız Edge Functions daxilindədir.
6. Admin hesabına daxil olun. Quruluş bölməsində şirkət, ilk şirkət admini, filial, əməkdaşlar, hazır səbəblər, növbə və şablon yaradın. Hər rolunu ayrıca hesabla yoxlayın. `?kiosk=1` yaddaşdaxili işçi giriş rejimidir.

## Foto saxlanması

Yoxlayan şəxsin fotosu cihazda JPEG kimi yenidən kodlanır. Maksimum tərəf 1280 piksel və maksimum fayl ölçüsü 450 000 baytdır. Bucket özəldir. Foto 48 saatdan sonra istifadəçiyə görünmür. Beş dəqiqəlik təmizləmə işi vaxtı bitmiş obyektləri Storage API ilə silir. Fotoya aid metadata, audit, tapşırıq və ulduz saxlanır. Cron HTTP çağırışı uğursuz olarsa növbəti iş yenidən yoxlayır. Cron icra tarixçəsini və Edge Function loglarını pilot zamanı yoxlayın. Böyük yığımda bir icra maksimum 200 fayl emal edir.

## Qəbul sınaqları

1. İki şirkət və iki şirkət admini yaradın. Hesabların bir-birinin filialını, heyətini, tapşırığını və fotosunu görə bilmədiyini yoxlayın.
2. İcraçını 08:00 növbəsinə salın. Gecikmiş giriş, hazır səbəb, fasilə və çıxışı yoxlayın. Açıq növbə eyni işçidə iki dəfə yaradılmamalıdır.
3. Mal qəbulu → anbar → vitrin addımlarını yaradın. İkinci addımı birinci addım bitməzdən əvvəl açmağa çalışın. Birinci addımı tamamlayıb təhvili qarşı tərəfdə təsdiqləyin. Sonra növbəti işi başladın.
4. Müdir işçini əvəz etsin və əlavə vaxtı təsdiqləsin. SQL-də tapşırıq hadisələrinin, auditin və əvvəlki məsulun saxlandığını yoxlayın.
5. Yoxlama fotosu yükləyin. Ulduz verin. Test layihəsində tək test fotosunun bitmə vaxtını keçmişə çəkin və təmizləmə funksiyasını işlədin. Şəkil Storage-dan silinməli, yoxlama qalmalıdır.
6. Ortaq cihazda bir hesabı kilidləyib ikinci işçi ilə daxil olun. İkinci işçi birincinin ekranını görməməlidir. Kioskda iki dəqiqə fəaliyyətsizlik ekranı kilidləyir.
7. Sahibkar hesabatına keçin. Tarix aralığını seçin, tamamlanan işlərə klikləyin və faktiki hadisəni açın. Bir dəfəlik rəy keçidində ikinci təqdimat rədd edilməlidir.

## Bu buraxılışın sərhədi

Ortaq cihaz rejimində işçi şirkət tərəfindən verilən şəxsi hesab məlumatı ilə daxil olur. Üz tanıma, canlılıq yoxlaması və ortaq cihazın serverdə qeydiyyatı bu buraxılışda qoşulmayıb. Biometrik təsdiq üçün provayder və cihaz sınağı tələb olunur. Səsli xatırlatmada siqnal işləyir. Uyğun Azərbaycan dili səsi olan cihaz adla xatırlada bilir. Supabase Realtime dəyişikliyi ekrana ötürür. Formla işləyərkən “Bu gün” düyməsi ilə yeniləmə mümkündür. Abunə, bonus qaydaları, etiraz və daha geniş filiallararası hesabat ayrıca mərhələdir. Planlı vaxtlar hazırda Bakı vaxtı üzrə daxil edilir. Taymer işçi tapşırığı başladanda serverdə açılır. Şəkillərin avtomatik təmizlənməsi yalnız funksiya və cədvəl işi aktiv olduqda işləyir.

## Lokal yoxlama

`npm ci` və `npm test` izolyasiya olunmuş PostgreSQL-də sxemi iki dəfə tətbiq edir və rol, növbə, asılılıq, ikitərəfli təhvil, foto, rəy ssenarilərini yoxlayır. Sınaq Auth və Storage sərhədlərini lokal cədvəllərlə modelləşdirir. Uzaq layihəyə yazmır.

## Şöbə və əməkdaş idarəetmə yeniləməsi

Mövcud layihədə əvvəlcə Supabase SQL Editor vasitəsilə `supabase/management-upgrade.sql` faylını işə salın. Təzə layihədə həmin faylı əsas `setup.sql`-dən sonra tətbiq edin. Sonra `provision-user` funksiyasını paketdəki fayldan yeniləyin və frontend fayllarını yayımlayın.

Şirkət admini öz şirkətində filial adını dəyişir və bütün filialların aşağı rollarını idarə edir. Filial admini yalnız öz filialının aşağı rollarını idarə edir. Müdir və növbə administratoru şöbələrin siyahısına baxır. Arxivləşdirmə, təyin edilmiş açıq iş və növbə olduqda əvvəlcə onların həllini tələb edir. Müvəqqəti şifrə ilə daxil olan istifadəçiyə şəxsi məlumatlar açılmadan əvvəl şifrəni dəyişmək tələb olunur. Şifrə yeniləməsini canlı Auth-da ayrıca yoxlayın.

### Yol xəritəsində qalan hissələr

- Ortaq planşetdə cihaz qeydiyyatı, avatar və üz təsdiqi. Hazırkı giriş e-poçt və şifrədir. Biometrika üçün seçilmiş cihaz və provayderlə təsdiq və hüquqi hazırlıq tələb olunur.
- Şirkət səviyyəsində rol əsasında təkrar istifadə edilən hazır iş şablonları, növbələrin avtomatik təkrarı, şöbə məsulunun ayrıca səlahiyyəti və vaxt toqquşması.
- Şöbə, mal, sənəd və kassa üçün ayrıca təhvil siyahıları. Hazırkı buraxılış tapşırığa bağlı iki tərəfli təhvili dəstəkləyir.
- Filiallararası müqayisə, qiymətləndirmə və etiraz, kommersiya abunəsi, platforma dəstək və audit paneli. Bonus dəyərləri və gecikmə hədləri təsdiqlənməlidir.
- Real cihazlarda PWA və ortaq sessiya sınaqları, real iş gününün pilotu, ikinci şirkət quraşdırması və ehtiyat nüsxədən bərpa sınağı.

## Meyvəçi pilot yeniləməsi

1. Mövcud bazada `setup.sql` və `management-upgrade.sql` artıq işlədilibsə, yalnız `supabase/pilot-upgrade.sql` faylını SQL Editor-də bütöv işlədin. Son sətir `commit;` olmalıdır. Təzə bazada bu fayllar qeyd edilən ardıcıllıqla tətbiq edilir.
2. Paketdəki faylları GitHub reposunda eyni qovluq yollarına əlavə edin. Yayımdan sonra səhifəni yeniləyin.
3. **Quruluş → İş şablonları → Hazır iş ardıcıllığı** bölməsində «Göyərti · mal qəbulundan vitrinə» seçin. Rollara mövcud əməkdaşları təyin edin və qaralamanı saxlayın.
4. **Quruluş → Növbələr** bölməsində əməkdaşların növbə və fasilələrini qaralamaya əlavə edin. Şablonu və onun başlama vaxtını seçib **Planı dərc et** düyməsinə basın.
5. İşçi öz növbəsini başlayır. Mal qəbul edən malı anbardara, qaiməni sənəd məsuluna təhvil verir. Anbardar qəbul edib satıcıya ötürür. Satıcı işi tamamlayır. Müdir foto və ulduzla yoxlayır. Sahibkar **Hesabatlar → Tamamlanma** bölməsində filialı, şöbəni və əməkdaşı seçib hadisəni açır.

Pilot yeniləməsində növbə planı və seçilmiş iş şablonu bir əməliyyatla dərc olunur. Eyni sorğunun təkrarı növbələri və işi çoxaltmır. Şöbə və əməkdaş hesabat filtrləri cari əməkdaş təyinatına əsaslanır. Müştəri rəyi filial səviyyəsində göstərilir. Təhvil nəticəsi mövcud iş hadisəsinə yazılır.

**Qalan əhatə.** Kioskda avatar və biometrik təsdiq, ayrıca təhvil sənədləri, şirkət miqyasında vəzifə kataloqu və filiallararası müqayisə, avtomatik təkrarlanan növbələr, şikayət və etiraz axınları, bonus və abunə bu paketdə yoxdur. Çoxşirkətli canlı sınaq, cihaz inteqrasiyası və ehtiyat nüsxədən bərpa ayrıca yoxlanmalıdır.
