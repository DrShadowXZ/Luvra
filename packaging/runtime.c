// SPDX-License-Identifier: MIT
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
static const char script[] =
#include "launch.h"
;
int main(int argc, char **argv) {
    char *path = realpath(argv[0], NULL);
    if (!path || access(path,R_OK)) path = realpath("/proc/self/exe",NULL);
    if (!path) { perror("image"); return 1; }
    char **args = calloc(argc + 5, sizeof *args);
    if (!args) return 1;
    args[0]="bash"; args[1]="-c"; args[2]=(char *)script;
    args[3]="Luvra"; args[4]=path;
    for (int i=1; i<argc; i++) args[i+4]=argv[i];
    execv("/bin/bash",args);
    perror("bash");
    return 1;
}
