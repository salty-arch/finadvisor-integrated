$jbr = "D:\IntelliJ IDEA Community Edition 2024.3.2.2\jbr"
$mvn = "D:\IntelliJ IDEA Community Edition 2024.3.2.2\plugins\maven\lib\maven3\bin\mvn.cmd"
if (Test-Path $jbr) {
    $env:JAVA_HOME = $jbr
    $env:PATH = "$jbr\bin;$env:PATH"
}
$env:MAVEN_OPTS = "-Xmx256m -Xms128m"
Write-Host "Compiling and starting FinAdvisor Integrated Server on http://localhost:7000 ..." -ForegroundColor Cyan
if (Test-Path $mvn) {
    & $mvn compile exec:java
} else {
    mvn compile exec:java
}
