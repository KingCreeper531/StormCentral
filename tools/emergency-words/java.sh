# java.sh <worktree> <messages> <out> [test]
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS; E=/tmp/claude-0/s/559245549039/scratchpad/em; C=$E/cls-$(basename $1); CP=$C:$(ls $E/jars/*.jar | tr '\n' ':')
rm -rf $C; bash $E/jv.sh $1 $C $E/jars && javac -cp $CP -d $C $E/jr/io/github/kingcreeper531/stormcentral/Run.java && java -cp $CP io.github.kingcreeper531.stormcentral.Run $2 $3
[ "$4" ] && (cd $1/android/app && java -cp $CP org.junit.runner.JUnitCore io.github.kingcreeper531.stormcentral.{NightRulesTest,WarningRulesTest,PushMessageTest,PushCryptoTest} 2>&1 | tail -6)
