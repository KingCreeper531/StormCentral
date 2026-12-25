# compile rules and tests from $1 into $2
J=android/app/src; P=io/github/kingcreeper531/stormcentral; CP=$(ls $3/*.jar | tr '\n' ':')
mkdir -p $2; unset JAVA_TOOL_OPTIONS
javac -nowarn -encoding UTF-8 -cp $CP -d $2 $1/$J/main/java/$P/{NightRules,WarningRules,PushMessage,WarningText,IsoTime,Lang,PushCrypto}.java $1/$J/test/java/$P/{NightRulesTest,WarningRulesTest,PushMessageTest,ForPhones,PushCryptoTest}.java 2>&1 | tail -15
