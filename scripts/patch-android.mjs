/* ================================================================
   Patch do projeto Android gerado pelo Capacitor.

   O diretório `android/` NÃO é versionado — o CI o recria do zero a
   cada build (`npx cap add android`). Qualquer ajuste no manifest ou
   no build.gradle precisa ser reaplicado por aqui, senão some.

   Faz cinco coisas:
   1. Permissões (contatos, notificações, alarme exato, armazenamento) + package
      visibility (Android 11+), sem as quais `@capacitor-community/contacts`
      falha ao ler a agenda, o AppLauncher não abre o app de Contatos e o
      FileOpener não acha nenhum leitor de PDF.
   2. Raízes do FileProvider em file_paths.xml, sem as quais entregar o
      PDF por content:// lança IllegalArgumentException.
   3. Ícone das notificações na barra de status. Sem um drawable próprio o
      @capacitor/local-notifications cai no ícone padrão do sistema — o
      círculo com "i".
   4. Plugin nativo `EbAgenda` (Java) + registro no MainActivity: grava os
      compromissos na agenda do aparelho (CalendarContract), na conta Google
      principal. Dali o Samsung Calendar lembra e o Google Agenda sincroniza
      sozinho. Fica aqui porque `android/` é recriado a cada build.
   5. Assinatura de release a partir de um keystore fixo. Sem isso o CI
      assina com o keystore de debug efêmero do runner — assinatura
      diferente a cada release, Android recusa atualizar por cima e o
      usuário precisa desinstalar, perdendo todo o IndexedDB.

   Uso: node scripts/patch-android.mjs
   ================================================================ */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const MANIFEST = 'android/app/src/main/AndroidManifest.xml';
const GRADLE = 'android/app/build.gradle';

/* ── 1. AndroidManifest ── */

/* WRITE_CONTACTS está aqui mesmo o app nunca escrevendo na agenda (criar
   contato é delegado ao app de Contatos via AppLauncher). O alias
   `contacts` do @capacitor-community/contacts cobre READ + WRITE, e o
   Capacitor recusa requestPermissions() se qualquer permissão do alias
   faltar no manifest — com só READ declarado, a chamada lançava
   "Missing the following permissions in AndroidManifest.xml:
   android.permission.WRITE_CONTACTS" e o sync morria antes do prompt.
   As duas caem no mesmo grupo de permissão do Android, então o usuário
   continua vendo um único pedido de acesso aos contatos. */
const PERMISSOES = [
  'android.permission.READ_CONTACTS',
  'android.permission.WRITE_CONTACTS',
  'android.permission.POST_NOTIFICATIONS',

  /* Alarme de 30 min antes do compromisso.
     Do Android 12 (API 31) em diante, AlarmManager.canScheduleExactAlarms()
     e' false sem uma destas duas — e o @capacitor/local-notifications entao
     cai em setAndAllowWhileIdle, que o Doze pode segurar por minutos. Com
     elas o plugin usa setExactAndAllowWhileIdle e o alarme sai na hora.

     · SCHEDULE_EXACT_ALARM (12/12L): o usuario precisa conceder em
       Ajustes > Alarmes e lembretes (o app abre essa tela sozinho).
     · USE_EXACT_ALARM (13+): concedida na instalacao, sem prompt. A Play
       Store so aceita essa em apps de alarme/agenda; a distribuicao aqui e'
       APK direto, mas se um dia for pra Play e for recusada, basta remover
       esta linha — o app continua funcionando com a de cima. */
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.VIBRATE',

  /* Compromissos gravados na agenda do aparelho (plugin EbAgenda). As duas
     caem no mesmo grupo: o usuário vê um único pedido de acesso à agenda. */
  'android.permission.READ_CALENDAR',
  'android.permission.WRITE_CALENDAR',

  /* Atualização in-app. O app é distribuído por APK direto, fora da Play
     Store, então ele mesmo baixa a versão nova e entrega ao instalador do
     Android — e quem entrega um .apk ao instalador precisa desta.

     Ela NÃO instala nada sozinha: o Android continua exigindo que o
     usuário autorize "instalar apps desconhecidos" para o Electric Budget
     (uma vez) e confirme cada instalação na tela do sistema. Sem a
     permissão aqui o Intent volta como activity not found e o app cai no
     plano B, que é abrir a página de releases no navegador. */
  'android.permission.REQUEST_INSTALL_PACKAGES',
];

/* Escrita na pasta pública Documentos. Da API 30 em diante o app já pode
   criar seus próprios arquivos lá sem permissão nenhuma, então o teto vai
   até 29 (o último Android que ainda exige a permissão, junto com o
   requestLegacyExternalStorage acima).

   O teto importa nos dois sentidos: sem ele o Android novo pediria acesso
   ao armazenamento à toa; e se fosse baixo demais (28), o Android 10
   ficaria com a permissão removida na instalação e o Capacitor recusaria
   requestPermissions() com "Missing the following permissions in
   AndroidManifest.xml" — o mesmo tropeço que o alias de contatos deu. */
const PERMISSOES_MAXSDK = [
  ['android.permission.WRITE_EXTERNAL_STORAGE', 29],
  ['android.permission.READ_EXTERNAL_STORAGE', 32],
];

/* Android 11+ esconde os outros apps instalados. Sem declarar as intents
   abaixo, AppLauncher.openUrl() para contatos e WhatsApp retorna erro, e
   o FileOpener não encontra nenhum leitor de PDF (o Intent volta como
   "activity not found" mesmo com o app instalado). */
const QUERIES = `    <queries>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:mimeType="vnd.android.cursor.dir/contact" />
        </intent>
        <intent>
            <action android:name="android.intent.action.INSERT" />
            <data android:mimeType="vnd.android.cursor.dir/contact" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="https" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:mimeType="application/pdf" />
        </intent>
        <intent>
            <action android:name="android.intent.action.SEND" />
            <data android:mimeType="application/pdf" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:mimeType="application/vnd.android.package-archive" />
        </intent>
    </queries>
`;

function patchManifest() {
  let xml = readFileSync(MANIFEST, 'utf8');

  /* Android 10 (API 29) é o único que exige o opt-out do armazenamento
     com escopo pra deixar o Filesystem escrever na pasta pública
     Documentos. Ignorado da API 30 em diante — lá o app já pode criar
     seus próprios arquivos lá. Sem isso, no Android 10, salvar o PDF em
     DOCUMENTS falha e cai pro diretório do app. */
  if (!xml.includes('requestLegacyExternalStorage')) {
    xml = xml.replace(
      '<application',
      '<application\n        android:requestLegacyExternalStorage="true"'
    );
  }

  for (const p of PERMISSOES) {
    if (xml.includes(p)) continue;
    xml = xml.replace(
      '</manifest>',
      `    <uses-permission android:name="${p}" />\n</manifest>`
    );
  }

  for (const [p, maxSdk] of PERMISSOES_MAXSDK) {
    if (xml.includes(p)) continue;
    xml = xml.replace(
      '</manifest>',
      `    <uses-permission android:name="${p}" android:maxSdkVersion="${maxSdk}" />\n</manifest>`
    );
  }

  if (!xml.includes('<queries>')) {
    xml = xml.replace('</manifest>', `${QUERIES}</manifest>`);
  }

  /* provider do EbPdf (ver 4b) — mesmas raízes do FileProvider do Capacitor */
  if (!xml.includes('.EbPdfProvider')) {
    xml = xml.replace('</application>', `    <provider
            android:name=".EbPdfProvider"
            android:authorities="\${applicationId}.ebpdf"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>
    </application>`);
  }

  writeFileSync(MANIFEST, xml);
  console.log('✓ AndroidManifest.xml: permissões + queries aplicadas');
}

/* ── 2. FileProvider ──
   O FileOpener/Share entrega o PDF por content:// via FileProvider. O
   file_paths.xml que o Capacitor gera só declara external-path e
   cache-path; se o Filesystem gravar no armazenamento interno do app
   (fallback), o provider não sabe mapear o caminho e o open explode com
   IllegalArgumentException. Declara todas as raízes de uma vez. */

const FILE_PATHS = 'android/app/src/main/res/xml/file_paths.xml';

const RAIZES = [
  ['files-path',          'app_files'],
  ['cache-path',          'app_cache'],
  ['external-path',       'external'],
  ['external-files-path', 'external_files'],
  ['external-cache-path', 'external_cache'],
  ['external-media-path', 'external_media'],
];

function patchFilePaths() {
  if (!existsSync(FILE_PATHS)) {
    console.log('· file_paths.xml ausente — nada a fazer');
    return;
  }
  let xml = readFileSync(FILE_PATHS, 'utf8');
  let mudou = false;

  for (const [tag, name] of RAIZES) {
    if (xml.includes(`<${tag} `)) continue;
    xml = xml.replace('</paths>', `    <${tag} name="${name}" path="." />\n</paths>`);
    mudou = true;
  }

  if (!mudou) {
    console.log('· file_paths.xml já cobre todas as raízes');
    return;
  }
  writeFileSync(FILE_PATHS, xml);
  console.log('✓ file_paths.xml: raízes do FileProvider completas');
}

/* ── 3. Ícone das notificações ──
   O Android só aproveita o canal alfa deste drawable: pinta a silhueta de
   branco (ou da cor de `iconColor`, definida em capacitor.config.json) e
   descarta o resto. Por isso o traçado é chapado, sem gradiente nem furo
   fino — meio-tom vira borrão na barra de status.

   O nome do arquivo tem que bater com
   plugins.LocalNotifications.smallIcon do capacitor.config.json; se não
   bater, o plugin não acha o recurso e volta pro ícone padrão do sistema
   (o círculo com "i"). */

const DRAWABLE_DIR = 'android/app/src/main/res/drawable';
const ICONE_NOTIF = `${DRAWABLE_DIR}/ic_stat_electric.xml`;

const ICONE_NOTIF_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24"
    android:tint="#FFFFFF">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M13.5,1.5 L4.5,13.2 h6.1 l-1.3,9.3 9.2,-12.2 h-6.3 z" />
</vector>
`;

function patchIconeNotificacao() {
  mkdirSync(DRAWABLE_DIR, { recursive: true });
  writeFileSync(ICONE_NOTIF, ICONE_NOTIF_XML);
  console.log('✓ drawable/ic_stat_electric.xml: ícone próprio das notificações');
}

/* ── 4. Plugin EbAgenda ──
   Grava cada compromisso como evento na agenda do aparelho, na agenda
   principal da conta Google (a mesma que o Samsung Calendar e o Google
   Agenda mostram). A sincronização com o Google é do próprio Android: sem
   login no app, sem Google Cloud, e funciona offline (sobe quando a
   internet volta). Os lembretes vão como Reminders do evento, então quem
   avisa é o Samsung Calendar.

   Escrito em Java de propósito: o projeto que o `cap add android` gera não
   aplica o plugin Kotlin, e um .kt aqui não compilaria. */

const APP_ID = JSON.parse(readFileSync('capacitor.config.json', 'utf8')).appId;
const PKG_DIR = 'android/app/src/main/java/' + APP_ID.replace(/\./g, '/');

const PLUGIN_JAVA = `package ${APP_ID};

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Compromissos na agenda do aparelho. Gerado por scripts/patch-android.mjs. */
@CapacitorPlugin(
    name = "EbAgenda",
    permissions = { @Permission(alias = "agenda",
        strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR }) }
)
public class EbAgendaPlugin extends Plugin {

    private static final String FUSO = "America/Sao_Paulo";

    private boolean temPermissao(PluginCall call) {
        if (getPermissionState("agenda") == PermissionState.GRANTED) return true;
        requestPermissionForAlias("agenda", call, "aposPermissao");
        return false;
    }

    @PermissionCallback
    private void aposPermissao(PluginCall call) {
        if (getPermissionState("agenda") != PermissionState.GRANTED) {
            call.reject("sem permissao", "SEM_PERMISSAO");
            return;
        }
        String m = call.getMethodName();
        if ("salvar".equals(m)) salvar(call);
        else if ("apagar".equals(m)) apagar(call);
        else if ("conta".equals(m)) conta(call);
        else call.resolve();
    }

    /** Agenda principal da conta Google; sem ela, a primeira agenda
     *  gravável que o dono controla. Retorna {id, conta} ou null. */
    private String[] agendaPrincipal() {
        ContentResolver cr = getContext().getContentResolver();
        String[] cols = { CalendarContract.Calendars._ID, CalendarContract.Calendars.ACCOUNT_NAME,
            CalendarContract.Calendars.ACCOUNT_TYPE, CalendarContract.Calendars.OWNER_ACCOUNT,
            CalendarContract.Calendars.IS_PRIMARY };
        String sel = CalendarContract.Calendars.VISIBLE + "=1 AND "
            + CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL + ">=" + CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR;
        String[] melhor = null;
        int nota = -1;
        try (Cursor c = cr.query(CalendarContract.Calendars.CONTENT_URI, cols, sel, null, null)) {
            if (c == null) return null;
            while (c.moveToNext()) {
                String conta = c.getString(1), tipo = c.getString(2), dono = c.getString(3);
                int n = 0;
                if ("com.google".equals(tipo)) n += 4;
                if (c.getInt(4) == 1) n += 2;
                if (conta != null && conta.equals(dono)) n += 1;
                if (n > nota) { nota = n; melhor = new String[] { String.valueOf(c.getLong(0)), conta }; }
            }
        }
        return melhor;
    }

    /** O evento ainda existe e não foi apagado no app de agenda? */
    private boolean eventoVivo(ContentResolver cr, long id) {
        Uri u = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id);
        try (Cursor c = cr.query(u, new String[] { CalendarContract.Events.DELETED }, null, null, null)) {
            return c != null && c.moveToFirst() && c.getInt(0) == 0;
        }
    }

    /** Cria ou atualiza. {eventId?, titulo, inicio, fim (ms), local, descricao, lembretes:[min]}
     *  → {eventId, conta}. Atualiza o mesmo evento: editar não duplica. */
    @PluginMethod
    public void salvar(PluginCall call) {
        if (!temPermissao(call)) return;
        try {
            ContentResolver cr = getContext().getContentResolver();
            String[] cal = agendaPrincipal();
            if (cal == null) { call.reject("nenhuma agenda gravavel no aparelho", "SEM_AGENDA"); return; }

            ContentValues cv = new ContentValues();
            cv.put(CalendarContract.Events.TITLE, call.getString("titulo", "Compromisso"));
            cv.put(CalendarContract.Events.DESCRIPTION, call.getString("descricao", ""));
            cv.put(CalendarContract.Events.EVENT_LOCATION, call.getString("local", ""));
            cv.put(CalendarContract.Events.DTSTART, call.getLong("inicio"));
            cv.put(CalendarContract.Events.DTEND, call.getLong("fim"));
            cv.put(CalendarContract.Events.EVENT_TIMEZONE, FUSO);
            cv.put(CalendarContract.Events.HAS_ALARM, 1);

            long id = -1;
            String eid = call.getString("eventId");
            if (eid != null && !eid.isEmpty()) {
                long antigo = Long.parseLong(eid);
                if (eventoVivo(cr, antigo)
                    && cr.update(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, antigo), cv, null, null) > 0) {
                    id = antigo;
                }
            }
            if (id < 0) {
                cv.put(CalendarContract.Events.CALENDAR_ID, Long.parseLong(cal[0]));
                Uri novo = cr.insert(CalendarContract.Events.CONTENT_URI, cv);
                if (novo == null) { call.reject("insert falhou"); return; }
                id = ContentUris.parseId(novo);
            }

            cr.delete(CalendarContract.Reminders.CONTENT_URI,
                CalendarContract.Reminders.EVENT_ID + "=?", new String[] { String.valueOf(id) });
            JSArray lembretes = call.getArray("lembretes", new JSArray());
            for (int i = 0; i < lembretes.length(); i++) {
                ContentValues r = new ContentValues();
                r.put(CalendarContract.Reminders.EVENT_ID, id);
                r.put(CalendarContract.Reminders.MINUTES, lembretes.getInt(i));
                r.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT);
                cr.insert(CalendarContract.Reminders.CONTENT_URI, r);
            }

            JSObject ret = new JSObject();
            ret.put("eventId", String.valueOf(id));
            ret.put("conta", cal[1]);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Falha ao gravar na agenda: " + e.getMessage());
        }
    }

    @PluginMethod
    public void apagar(PluginCall call) {
        if (!temPermissao(call)) return;
        try {
            String eid = call.getString("eventId");
            if (eid != null && !eid.isEmpty()) {
                getContext().getContentResolver().delete(
                    ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, Long.parseLong(eid)), null, null);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Falha ao apagar da agenda: " + e.getMessage());
        }
    }

    /** Conta Google da agenda usada — a tela de ajustes mostra, pra conferir
     *  que é a mesma conectada ao Secretário. */
    @PluginMethod
    public void conta(PluginCall call) {
        if (!temPermissao(call)) return;
        String[] cal = agendaPrincipal();
        JSObject ret = new JSObject();
        ret.put("conta", cal == null ? "" : cal[1]);
        call.resolve(ret);
    }
}
`;

/* ── 4b. Plugin EbPdf ──
   Envio do PDF com tipo FIXO application/pdf. O Share do Capacitor deduz o
   tipo pelo nome (MimeTypeMap.getFileExtensionFromUrl), cai em "*\/*" com
   nome fora do padrão e ainda anexa um ClipData "text/uri-list". Recebendo
   isso o WhatsApp trata como arquivo genérico.

   Só o tipo não bastou (v1.9.2): o MESMO arquivo, compartilhado pelo app
   Arquivos, ganha a prévia da página no WhatsApp; saindo pelo FileProvider,
   só o ícone. A diferença é que aquele provedor responde ao pedido de
   miniatura (ContentResolver.loadThumbnail → openTypedAssetFile "image/*")
   e o FileProvider não. O EbPdfProvider é um FileProvider que responde:
   desenha a página 1 com o PdfRenderer do próprio Android. */

const PROVIDER_PDF_JAVA = `package ${APP_ID};

import android.content.ClipDescription;
import android.content.res.AssetFileDescriptor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Point;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;

/** FileProvider que tambem entrega a miniatura da 1a pagina do PDF.
 *  Gerado por scripts/patch-android.mjs. */
public class EbPdfProvider extends FileProvider {

    private static final String PNG = "image/png";

    private boolean ehPdf(Uri uri) {
        return "application/pdf".equals(getType(uri));
    }

    @Override
    public String[] getStreamTypes(Uri uri, String mimeTypeFilter) {
        if (ehPdf(uri) && ClipDescription.compareMimeTypes(PNG, mimeTypeFilter)) {
            return new String[] { PNG };
        }
        return super.getStreamTypes(uri, mimeTypeFilter);
    }

    @Override
    public AssetFileDescriptor openTypedAssetFile(Uri uri, String mimeTypeFilter, Bundle opts)
            throws FileNotFoundException {
        if (!ehPdf(uri) || !ClipDescription.compareMimeTypes(PNG, mimeTypeFilter)) {
            return super.openTypedAssetFile(uri, mimeTypeFilter, opts);
        }
        int largura = 720;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && opts != null) {
            Point p = opts.getParcelable(android.content.ContentResolver.EXTRA_SIZE);
            if (p != null && p.x > 0) largura = Math.min(Math.max(p.x, 256), 1440);
        }
        File saida = new File(getContext().getCacheDir(), "ebpdf-thumb-" + Math.abs(uri.toString().hashCode()) + ".png");
        try (ParcelFileDescriptor pfd = openFile(uri, "r");
             PdfRenderer renderer = new PdfRenderer(pfd);
             PdfRenderer.Page pagina = renderer.openPage(0)) {
            int altura = Math.round(largura * (float) pagina.getHeight() / pagina.getWidth());
            Bitmap bmp = Bitmap.createBitmap(largura, altura, Bitmap.Config.ARGB_8888);
            bmp.eraseColor(Color.WHITE);   // PDF sem fundo sairia transparente
            pagina.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            try (FileOutputStream out = new FileOutputStream(saida)) {
                bmp.compress(Bitmap.CompressFormat.PNG, 100, out);
            }
            bmp.recycle();
        } catch (Exception e) {
            throw new FileNotFoundException("miniatura do PDF falhou: " + e.getMessage());
        }
        return new AssetFileDescriptor(
            ParcelFileDescriptor.open(saida, ParcelFileDescriptor.MODE_READ_ONLY), 0, AssetFileDescriptor.UNKNOWN_LENGTH);
    }
}
`;

const PLUGIN_PDF_JAVA = `package ${APP_ID};

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

/** Compartilha PDF como application/pdf. Gerado por scripts/patch-android.mjs. */
@CapacitorPlugin(name = "EbPdf")
public class EbPdfPlugin extends Plugin {

    @PluginMethod
    public void compartilhar(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("file:")) {
            call.reject("url de arquivo invalida");
            return;
        }
        try {
            File f = new File(Uri.parse(url).getPath());
            if (!f.exists()) {
                call.reject("arquivo nao encontrado");
                return;
            }
            // provider próprio (EbPdfProvider): entrega também a miniatura
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".ebpdf", f);

            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("application/pdf");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.setClipData(new ClipData(f.getName(), new String[] { "application/pdf" }, new ClipData.Item(uri)));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(send, call.getString("titulo", "Enviar PDF"));
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Falha ao compartilhar: " + e.getMessage());
        }
    }
}
`;

function patchPlugins() {
  mkdirSync(PKG_DIR, { recursive: true });
  writeFileSync(`${PKG_DIR}/EbAgendaPlugin.java`, PLUGIN_JAVA);
  writeFileSync(`${PKG_DIR}/EbPdfPlugin.java`, PLUGIN_PDF_JAVA);
  writeFileSync(`${PKG_DIR}/EbPdfProvider.java`, PROVIDER_PDF_JAVA);

  const main = `${PKG_DIR}/MainActivity.java`;
  if (!existsSync(main)) {
    console.log('· MainActivity.java ausente — plugin EbAgenda não registrado');
    return;
  }
  let java = readFileSync(main, 'utf8');
  if (java.includes('EbAgendaPlugin.class')) {
    console.log('· MainActivity já registra EbAgenda');
    return;
  }

  /* o template do Capacitor 6 é uma classe vazia; o registro precisa vir
     ANTES do super.onCreate(), senão a bridge já subiu sem o plugin */
  java = java.replace(
    /public class MainActivity extends BridgeActivity \{\s*\}/,
    `public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(EbAgendaPlugin.class);
        registerPlugin(EbPdfPlugin.class);
        super.onCreate(savedInstanceState);

        // Zoom desligado na marra. O meta viewport com user-scalable=no
        // cobre o caso normal, mas um arrasto começado na barra de baixo
        // ainda conseguia dar zoom-out: a moldura de "celular" voltava
        // centralizada, com o fundo azul em volta, e a tela inteira
        // ficava arrastável. Aqui o WebView nem oferece o gesto.
        android.webkit.WebSettings ws = getBridge().getWebView().getSettings();
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
    }
}`
  );
  if (!java.includes('EbAgendaPlugin.class')) {
    console.log('· MainActivity com formato inesperado — plugin EbAgenda NÃO registrado');
    return;
  }
  writeFileSync(main, java);
  console.log('✓ EbAgendaPlugin.java e EbPdfPlugin.java escritos e registrados no MainActivity');
}

/* ── 5. Assinatura de release ── */

function patchGradle() {
  if (!existsSync('android/app/release.keystore')) {
    console.log('· release.keystore ausente — build sairá com assinatura de debug');
    return;
  }

  let gradle = readFileSync(GRADLE, 'utf8');
  if (gradle.includes('releaseKeystore')) {
    console.log('· build.gradle já assinado');
    return;
  }

  const signing = `
    signingConfigs {
        releaseKeystore {
            storeFile file('release.keystore')
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_KEY_PASSWORD')
        }
    }
`;

  /* injeta signingConfigs logo após a abertura do bloco android { } */
  gradle = gradle.replace(/^android\s*\{/m, (m) => m + signing);

  /* aponta o buildType release para ele */
  gradle = gradle.replace(
    /(buildTypes\s*\{\s*release\s*\{)/,
    '$1\n            signingConfig signingConfigs.releaseKeystore'
  );

  writeFileSync(GRADLE, gradle);
  console.log('✓ build.gradle: signingConfig de release aplicada');
}

/* ── 6. versionCode / versionName a partir da tag ──
   O Capacitor gera sempre versionCode 1. Android recusa instalar por
   cima um APK com versionCode menor que o instalado, então derivamos um
   número crescente da tag (v1.2.0 → 10200). Sem tag, mantém o padrão. */

function patchVersao() {
  const ref = process.env.GITHUB_REF_NAME || '';
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(ref);
  if (!m) {
    console.log('· sem tag semver em GITHUB_REF_NAME — versão inalterada');
    return;
  }
  const [, maj, min, pat] = m.map(Number);
  const code = maj * 10000 + min * 100 + pat;
  const name = `${maj}.${min}.${pat}`;

  let gradle = readFileSync(GRADLE, 'utf8');
  gradle = gradle
    .replace(/versionCode\s+\d+/, `versionCode ${code}`)
    .replace(/versionName\s+"[^"]*"/, `versionName "${name}"`);
  writeFileSync(GRADLE, gradle);
  console.log(`✓ build.gradle: versionCode ${code} · versionName ${name}`);
}

patchManifest();
patchFilePaths();
patchIconeNotificacao();
patchPlugins();
patchVersao();
patchGradle();
