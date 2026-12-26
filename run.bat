@echo off
cd /d "%~dp0"
set "JBR=D:\IntelliJ IDEA Community Edition 2024.3.2.2\jbr"
set "MVN=D:\IntelliJ IDEA Community Edition 2024.3.2.2\plugins\maven\lib\maven3\bin\mvn.cmd"
if exist "%JBR%\bin\java.exe" (
    set "JAVA_HOME=%JBR%"
    set "PATH=%JBR%\bin;%PATH%"
)
set "MAVEN_OPTS=-Xmx256m -Xms128m"
echo Starting FinAdvisor Integrated Server on http://localhost:7000 ...
if exist "%MVN%" (
    call "%MVN%" compile exec:java
) else (
    call mvn compile exec:java
)
pause
