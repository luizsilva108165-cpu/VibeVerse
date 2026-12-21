# VibeVerse — Guia de Build, Assinatura e Distribuição

Este guia explica de forma simples como compilar e baixar o aplicativo **VibeVerse** (`com.vibeverse.camera`) para **Android (APK/AAB)**, **iOS (IPA)** e **HarmonyOS NEXT (HAP)** usando o **GitHub Actions**, sem precisar instalar ferramentas complexas no seu computador.

---

## 1. Como gerar os aplicativos no GitHub Actions

1. Abra o repositório do VibeVerse no GitHub.
2. Clique na aba **Actions**.
3. No menu esquerdo, escolha um dos fluxos:
   - **VibeVerse Build Center (All Platforms)** — compila todas as plataformas ou escolhe uma específica.
   - **Build Android (VibeVerse)** — gera somente o APK (e AAB se assinado).
   - **Build iOS (VibeVerse)** — valida o app no simulador e exporta IPA quando houver assinatura Apple.
   - **Build HarmonyOS NEXT (VibeVerse)** — gera o pacote `.hap` em um runner com o SDK oficial da Huawei.
4. Clique em **Run workflow**.
5. Escolha:
   - **platform**: `all`, `android`, `ios` ou `harmonyos`.
   - **build_type**: deixe **`debug`** para testes sem precisar de chaves de assinatura (use `release` apenas depois de cadastrar os segredos abaixo).
   - **version_name** e **build_number**: ex.: `1.0.0` e `1`.
   - **publish_release**: deixe **`false`** por padrão (marque `true` somente quando quiser criar uma release em rascunho no GitHub com binários assinados).
6. Clique no botão verde **Run workflow** e aguarde a execução terminar.

> Uma plataforma com erro ou bloqueio **não impede** as outras de terminar nem apaga os pacotes gerados com sucesso.

---

## 2. Como baixar o APK, IPA e HAP

1. Ao terminar o workflow, abra a execução concluída na aba **Actions**.
2. Role até a seção **Artifacts** (ou leia a tabela com links diretos no **Summary**).
3. Baixe o arquivo desejado:
   - `VibeVerse-Android-APK-Debug` → APK de teste instalável em Android 8.0+ (API 26+).
   - `VibeVerse-Android-APK-Release` → APK assinado de produção (quando os segredos Android estiverem configurados).
   - `VibeVerse-Android-AAB` → pacote para envio à Google Play Store.
   - `VibeVerse-iOS-Simulator-Validation` → validação do app no simulador macOS (**não** é um `.ipa` instalável em iPhone).
   - `VibeVerse-iOS-IPA` → pacote `.ipa` assinado (quando os segredos Apple estiverem configurados).
   - `VibeVerse-HarmonyOS-HAP` → pacote `.hap` gerado quando o SDK oficial HarmonyOS estiver instalado no runner.
   - `VibeVerse-Build-Report` → relatório `build-report.md`, `build-manifest.json` e `SHA256SUMS.txt`.

> Os artefatos do GitHub Actions ficam disponíveis por **14 dias** (debug/relatórios) ou **30 dias** (release) e exigem acesso ao repositório.

---

## 3. Como instalar o APK de teste no Android

1. Baixe e descompacte `VibeVerse-Android-APK-Debug`.
2. Copie o arquivo `VibeVerse-debug.apk` para o celular Android.
3. Toque no arquivo e permita **“Instalar apps desconhecidos”** apenas se solicitado pelo sistema.
4. Conclua a instalação e abra o VibeVerse.

---

## 4. Como configurar as chaves de assinatura (GitHub Secrets)

No GitHub, acesse: **Settings → Secrets and variables → Actions → New repository secret**.

> **Nunca** envie keystores, certificados `.p12`, perfis `.mobileprovision` ou senhas para dentro do código do projeto nem pelo chat.

### Android (Release APK e AAB)
- `ANDROID_KEYSTORE_BASE64`: arquivo `.jks` convertido em Base64 (`base64 -w0 release.jks`).
- `ANDROID_KEYSTORE_PASSWORD`: senha da keystore.
- `ANDROID_KEY_ALIAS`: alias da chave.
- `ANDROID_KEY_PASSWORD`: senha da chave.

Sem esses 4 segredos, o workflow continua gerando o **APK Debug** normalmente e avisa que a assinatura de produção está pendente.

### Apple iOS (IPA assinado)
- `IOS_CERTIFICATE_P12_BASE64`: certificado Apple Distribution/Development em `.p12` convertido em Base64.
- `IOS_CERTIFICATE_PASSWORD`: senha do `.p12`.
- `IOS_PROVISIONING_PROFILE_BASE64`: arquivo `.mobileprovision` convertido em Base64.
- `IOS_TEAM_ID`: Team ID da sua conta Apple Developer (10 caracteres).

Sem esses segredos, o workflow executa apenas a validação de **Simulador** e não cria um `.ipa` falso.

### HarmonyOS NEXT (HAP)
O SDK oficial da Huawei (DevEco Command Line Tools, `hvigorw`, `ohpm`) não vem pré-instalado no runner padrão `ubuntu-latest` do GitHub. Para compilar o `.hap` automaticamente:
1. Instale o **Huawei Command Line Tools / HarmonyOS SDK API 12+** em uma máquina Linux x64 própria.
2. Registre-a como **Self-hosted Runner** no GitHub (**Settings → Actions → Runners**).
3. Defina a variável de repositório (**Variables**, não Secrets): `HARMONYOS_RUNNER` com o label do seu runner.
4. Configure as variáveis de ambiente `DEVECO_SDK_HOME` e `ohpm`/`hvigorw` no PATH do runner.

Enquanto esse runner não estiver configurado, o workflow valida o bundle web e os assets em `harmonyos/entry/src/main/rawfile/dist/` e reporta `BLOCKED` de forma transparente.

---

## 5. Limitações conhecidas

- O ambiente de desenvolvimento **Google AI Studio** não possui `JDK/Android SDK`, `Xcode` nem `HarmonyOS SDK/Hvigor/OHPM`; por isso, os binários nativos finais são compilados nos runners do GitHub Actions (ou no Android Studio / Xcode / DevEco Studio).
- O iOS **sempre** exige macOS com Xcode para gerar `.ipa`.
- O envio para **Google Play**, **App Store Connect** e **AppGallery** é mantido como etapa manual separada para evitar publicação acidental de versões de teste.
- Runners macOS do GitHub Actions consomem mais minutos da cota gratuita do que runners Linux; acompanhe o uso em **Settings → Billing and plans**.
