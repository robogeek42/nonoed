#include <stdio.h>
/*
 * converter from the agon format to the JS editor
 */
int main(int argc, char** argv)
{
    FILE* inf;
    FILE* outf;
    if (argc < 3) {
        printf("usage %s <infile> <outfile>\n", argv[0]);
        return -1;
    }
    inf = fopen(argv[1], "rb");
    outf = fopen(argv[2], "wb");
    if (!inf || !outf) return -1;

    int GS = fgetc(inf);
    fputc(GS, outf);
    for (int i=0;i<GS*GS;i++)
    {
        int val = fgetc(inf);
        int out = 0;
        switch (val) {
            case 0:
                out = 0;
                break;
            case 1:
                out = 1;
                break;
            case 2:
                out = 0;
                break;
        }
        fputc(out, outf);
    }
    return 0;   
}
