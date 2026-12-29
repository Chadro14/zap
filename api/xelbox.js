import {createXelbox} from '../worker/index.mjs';
import {createFrembed,privatePreview} from '../worker/frembed.mjs';
import {privateStore} from '../worker/store.mjs';

const handle=createXelbox({
  store:process.env.BLOB_READ_WRITE_TOKEN?privateStore():null,
  frembed:privatePreview(process.env)
    ?createFrembed():undefined,
  tmdb:process.env.TMDB_READ_TOKEN
});
export default {fetch:handle};
